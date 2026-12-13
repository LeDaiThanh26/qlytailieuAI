package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.entity.*;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.*;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class ProcessingService {

    private final DocumentRepository documentRepository;
    private final DocumentVersionRepository documentVersionRepository;
    private final ProcessingTaskRepository processingTaskRepository;
    private final ExtractedContentRepository extractedContentRepository;
    private final TextChunkRepository textChunkRepository;
    private final ProcessingWorker processingWorker;
    private final CurrentUserService currentUserService;
    private final DocumentAccessService documentAccessService;

    private Document requireOwnedOrAdminDocument(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        Document document = documentRepository.findByIdAndDeletedFalse(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_NOT_EXISTED));
        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(user.getId());
        if (!isOwner && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }
        return document;
    }

    private Document requireAccessibleDocument(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        return documentAccessService.getAccessibleDocument(documentId, user);
    }

    // 1. Yêu cầu xử lý tài liệu
    @Transactional
    public ProcessingTaskResponse processDocument(Integer documentId) {

        Document document = requireOwnedOrAdminDocument(documentId);

        if ("PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus())) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));

        ProcessingTask task = ProcessingTask.builder()
                .documentVersion(version)
                .taskType("DOCUMENT_PROCESSING")
                .status("PENDING")
                .build();

        task = processingTaskRepository.saveAndFlush(task);
        final Integer taskId = task.getId();

        log.info("[ProcessingService] Đã tạo ProcessingTask id={} cho documentId={}", taskId, documentId);

        // Kích hoạt worker CHỈ SAU KHI transaction hiện tại đã commit vào DB
        // Tránh race condition khi thread @Async chạy trước khi DB commit task
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    log.info("[ProcessingService] Transaction committed, kích hoạt processingWorker cho taskId={}", taskId);
                    processingWorker.process(taskId);
                }
            });
        } else {
            processingWorker.process(taskId);
        }

        return ProcessingTaskResponse.fromEntity(task);
    }

    // 2. Xem trạng thái xử lý tài liệu
    public List<ProcessingTaskResponse> getDocumentProcessing(Integer documentId) {
        requireAccessibleDocument(documentId);

        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));

        return processingTaskRepository
                .findByDocumentVersion_IdOrderByIdDesc(version.getId())
                .stream()
                .map(ProcessingTaskResponse::fromEntity)
                .toList();
    }

    // 3. Xem chi tiết tác vụ
    public ProcessingTaskResponse getProcessingTask(Integer taskId) {

        ProcessingTask task = processingTaskRepository.findById(taskId)
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST));

        if (task.getDocumentVersion() != null && task.getDocumentVersion().getDocument() != null) {
            requireAccessibleDocument(task.getDocumentVersion().getDocument().getId());
        }

        return ProcessingTaskResponse.fromEntity(task);
    }

    // 4. Thử lại tác vụ thất bại
    @Transactional
    public ProcessingTaskResponse retryProcessingTask(Integer taskId) {

        ProcessingTask oldTask = processingTaskRepository.findById(taskId)
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST));

        if (oldTask.getDocumentVersion() != null && oldTask.getDocumentVersion().getDocument() != null) {
            requireOwnedOrAdminDocument(oldTask.getDocumentVersion().getDocument().getId());
        }

        if (!"FAILED".equals(oldTask.getStatus())) {
            throw new AppException(ErrorCode.INVALID_STATUS);
        }

        if (oldTask.getDocumentVersion() != null && oldTask.getDocumentVersion().getDocument() != null) {
            Document doc = oldTask.getDocumentVersion().getDocument();
            doc.setStatus("UPLOADED");
            documentRepository.save(doc);
        }

        ProcessingTask newTask = ProcessingTask.builder()
                .documentVersion(oldTask.getDocumentVersion())
                .taskType(oldTask.getTaskType())
                .status("PENDING")
                .build();

        newTask = processingTaskRepository.saveAndFlush(newTask);
        final Integer newTaskId = newTask.getId();

        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    log.info("[ProcessingService] Transaction committed, kích hoạt processingWorker cho retry taskId={}", newTaskId);
                    processingWorker.process(newTaskId);
                }
            });
        } else {
            processingWorker.process(newTaskId);
        }

        return ProcessingTaskResponse.fromEntity(newTask);
    }

    // 5. Xem nội dung đã trích xuất
    public ExtractedContentResponse getExtractedContent(Integer documentId) {
        requireAccessibleDocument(documentId);

        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));

        ExtractedContent content = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_CONTENT_NOT_EXISTED));

        return ExtractedContentResponse.fromEntity(content);
    }

    // 6. Xem các đoạn văn bản đã chia
    public List<DocumentChunkResponse> getDocumentChunks(Integer documentId) {
        requireAccessibleDocument(documentId);

        DocumentVersion version = documentVersionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElse(null);

        if (version == null) {
            return java.util.Collections.emptyList();
        }

        ExtractedContent content = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElse(null);

        if (content == null) {
            return java.util.Collections.emptyList();
        }

        return textChunkRepository
                .findByExtractedContent_IdOrderBySequenceNumberAsc(content.getId())
                .stream()
                .map(DocumentChunkResponse::fromEntity)
                .toList();
    }
}