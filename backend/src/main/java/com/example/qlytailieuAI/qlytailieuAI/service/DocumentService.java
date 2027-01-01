package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCheckDuplicateRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiChunkCandidate;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCreationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentUpdateRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCheckDuplicateResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentStarResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentVersionResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DuplicateCheckResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ProcessingTaskResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategory;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentShare;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentStar;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.entity.ExtractedContent;
import com.example.qlytailieuAI.qlytailieuAI.entity.Folder;
import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.mapper.CategoryMapper;
import com.example.qlytailieuAI.qlytailieuAI.mapper.DocumentMapper;
import com.example.qlytailieuAI.qlytailieuAI.repository.ActivityLogRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentReviewRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentShareRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentStarRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentVersionRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ExtractedContentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.FolderRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ProcessingTaskRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ReferenceSourceRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.TextChunkRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class DocumentService {

    DocumentRepository documentRepository;
    DocumentVersionRepository documentVersionRepository;
    DocumentShareRepository documentShareRepository;
    DocumentCategoryRepository documentCategoryRepository;
    DocumentStarRepository documentStarRepository;
    FolderRepository folderRepository;
    ActivityLogRepository activityLogRepository;
    DocumentReviewRepository documentReviewRepository;
    ProcessingTaskRepository processingTaskRepository;
    ExtractedContentRepository extractedContentRepository;
    TextChunkRepository textChunkRepository;
    ReferenceSourceRepository referenceSourceRepository;
    DocumentMapper documentMapper;
    CategoryMapper categoryMapper;
    CurrentUserService currentUserService;
    DocumentAccessService documentAccessService;
    FileStorageService fileStorageService;
    ActivityLogService activityLogService;
    ProcessingService processingService;
    AiServiceClient aiServiceClient;

    // 1. Upload tài liệu mới
    @Transactional
    public DocumentResponse createDocument(DocumentCreationRequest request) {

        User user = currentUserService.getCurrentUser();

        MultipartFile file = request.getFile();

        validateFile(file);

        Folder folder = null;

        if (request.getFolderId() != null) {
            folder = folderRepository
                    .findByIdAndUser_Id(
                            request.getFolderId(),
                            user.getId()
                    )
                    .orElseThrow(() ->
                            new AppException(ErrorCode.FOLDER_NOT_EXISTED)
                    );
        }

        String hash = fileStorageService.calculateSHA256(file);
        String storagePath = fileStorageService.storeFile(file);

        try {
            LocalDateTime now = LocalDateTime.now();

            String cleanFilename = StringUtils.cleanPath(file.getOriginalFilename() != null ? file.getOriginalFilename() : "");
            String ext = "";
            if (cleanFilename.contains(".")) {
                ext = cleanFilename.substring(cleanFilename.lastIndexOf(".") + 1).toUpperCase();
            }

            String docType = request.getDocumentType();
            if (docType == null || docType.isBlank()) {
                docType = ext;
            }

            String meta = request.getMetadata();
            if (meta == null || meta.isBlank()) {
                meta = String.format(
                        "{\"originalFilename\":\"%s\",\"fileSize\":%d,\"contentType\":\"%s\"}",
                        cleanFilename.replace("\"", "\\\""),
                        file.getSize(),
                        file.getContentType() != null ? file.getContentType() : "application/octet-stream"
                );
            }

            Document document = Document.builder()
                    .uploader(user)
                    .folder(folder)
                    .title(request.getTitle().trim())
                    .status("UPLOADED")
                    .documentType(docType)
                    .metadata(meta)
                    .deleted(false)
                    .uploadedAt(now)
                    .updatedAt(now)
                    .build();

            document = documentRepository.save(document);

            DocumentVersion version = DocumentVersion.builder()
                    .document(document)
                    .createdByUserId(user.getId())
                    .versionNumber(1)
                    .originalFilename(
                            StringUtils.cleanPath(file.getOriginalFilename())
                    )
                    .storagePath(storagePath)
                    .fileSize(file.getSize())
                    .sha256Hash(hash)
                    .notes(request.getNotes())
                    .isCurrent(true)
                    .createdAt(now)
                    .build();

            version = documentVersionRepository.save(version);

            try {
                activityLogService.logCurrentUser(
                        version,
                        null,
                        "UPLOAD",
                        "Tải lên tài liệu: " + document.getTitle()
                );
            } catch (Exception e) {
                log.warn("Failed to log activity for createDocument: {}", e.getMessage());
            }

            log.info("Created document with ID: {}", document.getId());

            DocumentResponse response = toDocumentResponse(document, version);

            try {
                ProcessingTaskResponse task = processingService.processDocument(document.getId());
                if (task != null) {
                    response.setProcessingTaskId(task.getId());
                    log.info("Automatically triggered AI processing for document ID: {}, task ID: {}", document.getId(), task.getId());
                }
            } catch (Exception e) {
                log.error("Failed to automatically trigger AI processing for document {}: {}", document.getId(), e.getMessage(), e);
            }

            return response;

        } catch (RuntimeException e) {
            fileStorageService.deleteFile(storagePath);
            throw e;
        }
    }

    // 2. Lấy danh sách tài liệu
    @Transactional(readOnly = true)
    public List<DocumentResponse> getDocuments(Integer folderId) {

        User user = currentUserService.getCurrentUser();

        List<Document> docs;
        if (folderId != null) {
            docs = documentRepository.findAllByUploader_IdAndFolder_IdAndDeletedFalseOrderByUploadedAtDesc(
                    user.getId(), folderId
            );
        } else {
            docs = documentRepository.findAllByUploader_IdAndDeletedFalseOrderByUploadedAtDesc(
                    user.getId()
            );
        }

        return toDocumentResponses(docs, user);
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> getDocuments() {
        return getDocuments(null);
    }

    // 3. Xem chi tiết tài liệu
    @Transactional(readOnly = true)
    public DocumentResponse getDocument(Integer documentId) {

        User user = currentUserService.getCurrentUser();
        Document document = getAccessibleDocument(documentId, user);

        DocumentVersion version = getCurrentVersion(documentId);

        return toDocumentResponse(document, version);
    }

    // 4. Cập nhật tài liệu
    @Transactional
    public DocumentResponse updateDocument(
            Integer documentId,
            DocumentUpdateRequest request
    ) {
        boolean isUpdateTime = false;
        Document document = getOwnedDocument(documentId);

        if (isReviewRestricted(document) && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        if (request.getTitle() != null) {

            if (request.getTitle().isBlank()) {
                throw new AppException(ErrorCode.INVALID_DOCUMENT_TITLE);
            }

            document.setTitle(request.getTitle().trim());
            isUpdateTime = true;
        }

        if (Boolean.TRUE.equals(request.getMoveToRoot())) {
            document.setFolder(null);

        } else if (request.getFolderId() != null) {

            Folder folder = folderRepository
                    .findByIdAndUser_Id(
                            request.getFolderId(),
                            document.getUploader().getId()
                    )
                    .orElseThrow(() ->
                            new AppException(ErrorCode.FOLDER_NOT_EXISTED)
                    );

            document.setFolder(folder);
        }

        if (request.getDocumentType() != null && !request.getDocumentType().isBlank()) {
            document.setDocumentType(request.getDocumentType().trim());
            isUpdateTime = true;
        }

        if (request.getMetadata() != null) {
            document.setMetadata(request.getMetadata());
            isUpdateTime = true;
        }

        if (request.getNotes() != null || request.getDescription() != null) {
            String noteText = request.getNotes() != null ? request.getNotes().trim() : request.getDescription().trim();
            DocumentVersion currentVersion = getCurrentVersion(documentId);
            if (currentVersion != null) {
                currentVersion.setNotes(noteText);
                documentVersionRepository.save(currentVersion);
                isUpdateTime = true;
            }
        }

        if(isUpdateTime)
            document.setUpdatedAt(LocalDateTime.now());

        documentRepository.save(document);

        DocumentVersion currentV = getCurrentVersion(documentId);
        try {
            activityLogService.logCurrentUser(
                    currentV,
                    null,
                    "UPDATE_DOCUMENT",
                    "Cập nhật tài liệu: " + document.getTitle()
            );
        } catch (Exception e) {
            log.warn("Failed to log activity for updateDocument: {}", e.getMessage());
        }

        return toDocumentResponse(
                document,
                currentV
        );
    }

    // 5. Xóa mềm tài liệu
    @Transactional
    public void deleteDocument(Integer documentId) {

        Document document = getOwnedDocument(documentId);

        LocalDateTime now = LocalDateTime.now();

        document.setDeleted(true);
        document.setDeletedAt(now);
        document.setUpdatedAt(now);

        documentRepository.save(document);

        try {
            DocumentVersion currentV = getCurrentVersion(documentId);
            activityLogService.logCurrentUser(
                    currentV,
                    null,
                    "DELETE_DOCUMENT",
                    "Xóa tài liệu: " + document.getTitle()
            );
        } catch (Exception e) {
            log.warn("Failed to log activity for deleteDocument: {}", e.getMessage());
        }

        log.info("Deleted document with ID: {}", documentId);
    }

    // 5b. Danh sách tài liệu trong thùng rác
    @Transactional(readOnly = true)
    public List<DocumentResponse> getTrashDocuments() {
        User user = currentUserService.getCurrentUser();
        List<Document> docs = documentRepository
                .findAllByUploader_IdAndDeletedTrueOrderByDeletedAtDesc(user.getId());
        return toDocumentResponses(docs, user);
    }

    // 5c. Khôi phục tài liệu từ thùng rác
    @Transactional
    public DocumentResponse restoreDocument(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        Document document = documentRepository
                .findByIdAndUploader_IdAndDeletedTrue(documentId, user.getId())
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_NOT_EXISTED));

        if (document.getFolder() != null && !folderRepository.existsById(document.getFolder().getId())) {
            document.setFolder(null);
        }
        document.setDeleted(false);
        document.setDeletedAt(null);
        document.setUpdatedAt(LocalDateTime.now());
        documentRepository.save(document);

        DocumentVersion currentV = getCurrentVersion(documentId);
        try {
            activityLogService.logCurrentUser(
                    currentV,
                    null,
                    "RESTORE_DOCUMENT",
                    "Khôi phục tài liệu từ thùng rác: " + document.getTitle()
            );
        } catch (Exception e) {
            log.warn("Failed to log activity for restoreDocument: {}", e.getMessage());
        }

        return toDocumentResponse(document, currentV);
    }

    // 5d. Xóa vĩnh viễn 1 tài liệu trong thùng rác
    @Transactional
    public void permanentlyDeleteDocument(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        Document document = documentRepository
                .findByIdAndUploader_IdAndDeletedTrue(documentId, user.getId())
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_NOT_EXISTED));

        purgeDocument(document, user);
    }

    // 5e. Dọn sạch toàn bộ thùng rác của người dùng
    @Transactional
    public int emptyTrash() {
        User user = currentUserService.getCurrentUser();
        List<Document> trashed = documentRepository
                .findAllByUploader_IdAndDeletedTrueOrderByDeletedAtDesc(user.getId());
        for (Document doc : trashed) {
            purgeDocument(doc, user);
        }
        return trashed.size();
    }

    private void purgeDocument(Document document, User actor) {
        Integer documentId = document.getId();
        String title = document.getTitle();

        // 1. Gỡ FK trong ActivityLog cho các lượt chia sẻ của tài liệu rồi xóa shares & categories
        List<Integer> shareIds = documentShareRepository.findIdsByDocumentId(documentId);
        for (Integer shareId : shareIds) {
            activityLogRepository.detachDocumentShare(shareId);
        }
        documentShareRepository.deleteByDocumentId(documentId);
        documentCategoryRepository.deleteByDocumentId(documentId);
        documentStarRepository.deleteByDocumentId(documentId);

        // 2. Xóa các dữ liệu phụ thuộc phiên bản theo đúng thứ tự khóa ngoại (không nạp entity vào Session để tránh TransientObjectException)
        List<Integer> versionIds = documentVersionRepository.findIdsByDocumentId(documentId);
        List<String> storagePaths = documentVersionRepository.findStoragePathsByDocumentId(documentId)
                .stream()
                .filter(p -> p != null && !p.isBlank())
                .toList();

        if (!versionIds.isEmpty()) {
            activityLogRepository.detachDocumentVersions(versionIds);
            List<Integer> extractedIds = extractedContentRepository.findIdsByDocumentVersionIds(versionIds);
            if (!extractedIds.isEmpty()) {
                List<Integer> chunkIds = textChunkRepository.findIdsByExtractedContentIds(extractedIds);
                if (!chunkIds.isEmpty()) {
                    referenceSourceRepository.deleteByTextChunkIds(chunkIds);
                }
                textChunkRepository.deleteByExtractedContentIds(extractedIds);
                extractedContentRepository.deleteByDocumentVersionIds(versionIds);
            }
            processingTaskRepository.deleteByVersionIds(versionIds);
            documentReviewRepository.deleteByVersionIds(versionIds);
        }

        documentVersionRepository.deleteByDocumentId(documentId);
        documentRepository.deleteDocumentById(documentId);

        // 3. Ghi nhật ký xóa vĩnh viễn (không gắn version vì đã xóa)
        try {
            activityLogService.log(
                    actor,
                    null,
                    null,
                    "PERMANENT_DELETE_DOCUMENT",
                    "Xóa vĩnh viễn tài liệu: " + title
            );
        } catch (Exception e) {
            log.warn("Failed to log activity for permanentlyDeleteDocument: {}", e.getMessage());
        }

        // 4. Dọn file vật lý trên ổ đĩa
        for (String path : storagePaths) {
            try {
                fileStorageService.deleteFile(path);
            } catch (Exception e) {
                log.warn("Failed to delete physical file '{}' for doc {}: {}", path, documentId, e.getMessage());
            }
        }

        // 5. Dọn vector tương ứng trong Qdrant (best-effort)
        aiServiceClient.deleteDocumentVectors(documentId);
    }

    // 6. Upload phiên bản mới
    @Transactional
    public DocumentVersionResponse uploadNewVersion(
            Integer documentId,
            MultipartFile file,
            String notes
    ) {

        Document document = getOwnedDocument(documentId);

        validateFile(file);

        DocumentVersion latestVersion = documentVersionRepository
                .findTopByDocument_IdOrderByVersionNumberDesc(documentId)
                .orElseThrow(() ->
                        new AppException(
                                ErrorCode.DOCUMENT_VERSION_NOT_EXISTED
                        )
                );

        String hash = fileStorageService.calculateSHA256(file);

        if (hash.equals(latestVersion.getSha256Hash())) {
            throw new AppException(
                    ErrorCode.DUPLICATE_DOCUMENT_VERSION
            );
        }

        String storagePath = fileStorageService.storeFile(file);

        try {
            LocalDateTime now = LocalDateTime.now();

            latestVersion.setIsCurrent(false);
            documentVersionRepository.save(latestVersion);

            DocumentVersion newVersion = DocumentVersion.builder()
                    .document(document)
                    .createdByUserId(document.getUploader().getId())
                    .versionNumber(latestVersion.getVersionNumber() + 1)
                    .originalFilename(
                            StringUtils.cleanPath(file.getOriginalFilename())
                    )
                    .storagePath(storagePath)
                    .fileSize(file.getSize())
                    .sha256Hash(hash)
                    .notes(notes)
                    .isCurrent(true)
                    .createdAt(now)
                    .build();

            newVersion = documentVersionRepository.save(newVersion);

            document.setStatus("UPLOADED");
            document.setUpdatedAt(now);
            documentRepository.save(document);

            try {
                activityLogService.logCurrentUser(
                        newVersion,
                        null,
                        "UPLOAD_VERSION",
                        "Tải lên phiên bản v" + newVersion.getVersionNumber() + " cho tài liệu: " + document.getTitle()
                );
            } catch (Exception e) {
                log.warn("Failed to log activity for uploadNewVersion: {}", e.getMessage());
            }

            log.info(
                    "Uploaded version {} for document {}",
                    newVersion.getVersionNumber(),
                    documentId
            );

            DocumentVersionResponse versionResponse = documentMapper.toVersionResponse(newVersion);

            try {
                ProcessingTaskResponse task = processingService.processDocument(documentId);
                if (task != null) {
                    versionResponse.setProcessingTaskId(task.getId());
                    log.info("Automatically triggered AI processing for new version of document ID: {}, task ID: {}", documentId, task.getId());
                }
            } catch (Exception e) {
                log.error("Failed to automatically trigger AI processing for new version of document {}: {}", documentId, e.getMessage());
            }

            return versionResponse;

        } catch (RuntimeException e) {
            fileStorageService.deleteFile(storagePath);
            throw e;
        }
    }

    // 7. Lấy lịch sử phiên bản
    @Transactional(readOnly = true)
    public List<DocumentVersionResponse> getDocumentVersions(
            Integer documentId
    ) {

        User user = currentUserService.getCurrentUser();
        getAccessibleDocument(documentId, user);

        return documentVersionRepository
                .findAllByDocument_IdOrderByVersionNumberDesc(documentId)
                .stream()
                .map(documentMapper::toVersionResponse)
                .toList();
    }

    // 8. Chi tiết phiên bản
    @Transactional(readOnly = true)
    public DocumentVersionResponse getDocumentVersion(
            Integer documentId,
            Integer versionId
    ) {

        User user = currentUserService.getCurrentUser();
        getAccessibleDocument(documentId, user);

        DocumentVersion version = documentVersionRepository
                .findByIdAndDocument_Id(versionId, documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED)
                );

        return documentMapper.toVersionResponse(version);
    }

    // 9. Khôi phục phiên bản cũ
    @Transactional
    public DocumentVersionResponse restoreVersion(
            Integer documentId,
            Integer versionId
    ) {

        Document document = getOwnedDocument(documentId);

        if (isReviewRestricted(document) && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        DocumentVersion targetVersion = getOwnedVersion(
                documentId,
                versionId
        );

        DocumentVersion currentVersion = getCurrentVersion(documentId);

        if (currentVersion.getId().equals(targetVersion.getId())) {
            return documentMapper.toVersionResponse(targetVersion);
        }

        currentVersion.setIsCurrent(false);
        documentVersionRepository.save(currentVersion);

        targetVersion.setIsCurrent(true);
        documentVersionRepository.save(targetVersion);

        document.setUpdatedAt(LocalDateTime.now());
        documentRepository.save(document);

        try {
            activityLogService.logCurrentUser(
                    targetVersion,
                    null,
                    "RESTORE_VERSION",
                    "Khôi phục về phiên bản v" + targetVersion.getVersionNumber() + " cho tài liệu: " + document.getTitle()
            );
        } catch (Exception e) {
            log.warn("Failed to log activity for restoreVersion: {}", e.getMessage());
        }

        log.info(
                "Restored version {} for document {}",
                versionId,
                documentId
        );

        return documentMapper.toVersionResponse(targetVersion);
    }

    // 10. Lấy phiên bản hiện hành để xem / preview
    @Transactional(readOnly = true)
    public DocumentVersion getCurrentDocumentVersion(Integer documentId) {

        User user = currentUserService.getCurrentUser();
        Document document = getAccessibleDocument(documentId, user);

        if (isReviewRestricted(document) && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return getCurrentVersion(documentId);
    }

    // 10b. Lấy phiên bản hiện hành để download
    @Transactional(readOnly = true)
    public DocumentVersion getCurrentDocumentVersionForDownload(Integer documentId) {

        User user = currentUserService.getCurrentUser();
        Document document = getAccessibleDocument(documentId, user);

        if (isReviewRestricted(document) && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(user.getId());

        if (!isOwner && !currentUserService.isAdmin()) {
            List<DocumentShare> activeShares = documentShareRepository
                    .findActiveShares(documentId, user.getId(), LocalDateTime.now());
            boolean canDownload = activeShares.stream()
                    .anyMatch(s -> "DOWNLOAD".equalsIgnoreCase(s.getAccessLevel()));
            if (!canDownload) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
        }

        return getCurrentVersion(documentId);
    }

    // 11. Lấy phiên bản cụ thể để download
    @Transactional(readOnly = true)
    public DocumentVersion getDocumentVersionForDownload(
            Integer documentId,
            Integer versionId
    ) {

        User user = currentUserService.getCurrentUser();
        Document document = getAccessibleDocument(documentId, user);

        if (isReviewRestricted(document) && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(user.getId());

        if (!isOwner && !currentUserService.isAdmin()) {
            List<DocumentShare> activeShares = documentShareRepository
                    .findActiveShares(documentId, user.getId(), LocalDateTime.now());
            boolean canDownload = activeShares.stream()
                    .anyMatch(s -> "DOWNLOAD".equalsIgnoreCase(s.getAccessLevel()));
            if (!canDownload) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
        }

        return documentVersionRepository
                .findByIdAndDocument_Id(versionId, documentId)
                .orElseThrow(() ->
                        new AppException(
                                ErrorCode.DOCUMENT_VERSION_NOT_EXISTED
                        )
                );
    }

    // 12. Đọc file
    public Resource loadFile(String storagePath) {
        return fileStorageService.loadFile(storagePath);
    }

    // ================= PRIVATE METHODS =================

    private Document getAccessibleDocument(Integer documentId, User user) {

        Document document = documentRepository
                .findByIdAndDeletedFalse(documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );

        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(user.getId());

        boolean isShared = documentShareRepository
                .hasActiveShare(documentId, user.getId(), LocalDateTime.now());

        if (!isOwner && !isShared && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        if (!isOwner && !currentUserService.isAdmin() && isReviewRestricted(document)) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return document;
    }

    private boolean isReviewRestricted(Document document) {
        if (document == null || document.getStatus() == null) return false;
        return "PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus());
    }

    private Document getOwnedDocument(Integer documentId) {

        User user = currentUserService.getCurrentUser();

        return documentRepository
                .findByIdAndUploader_IdAndDeletedFalse(
                        documentId,
                        user.getId()
                )
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );
    }

    private DocumentVersion getCurrentVersion(Integer documentId) {

        return documentVersionRepository
                .findByDocument_IdAndIsCurrentTrue(documentId)
                .orElseThrow(() ->
                        new AppException(
                                ErrorCode.DOCUMENT_VERSION_NOT_EXISTED
                        )
                );
    }

    private DocumentVersion getOwnedVersion(
            Integer documentId,
            Integer versionId
    ) {

        return documentVersionRepository
                .findByIdAndDocument_Id(versionId, documentId)
                .orElseThrow(() ->
                        new AppException(
                                ErrorCode.DOCUMENT_VERSION_NOT_EXISTED
                        )
                );
    }

    private List<DocumentResponse> toDocumentResponses(List<Document> documents, User user) {
        if (documents == null || documents.isEmpty()) {
            return List.of();
        }

        List<Integer> docIds = documents.stream()
                .map(Document::getId)
                .toList();

        java.util.Map<Integer, DocumentVersion> currentVersionByDocId = documentVersionRepository
                .findAllByDocument_IdInAndIsCurrentTrue(docIds)
                .stream()
                .collect(java.util.stream.Collectors.toMap(
                        v -> v.getDocument().getId(),
                        java.util.function.Function.identity(),
                        (a, b) -> a
                ));

        java.util.Map<Integer, List<CategoryResponse>> categoriesByDocId = new java.util.HashMap<>();
        for (DocumentCategory dc : documentCategoryRepository.findAllActiveWithCategoryByDocumentIds(docIds)) {
            categoriesByDocId
                    .computeIfAbsent(dc.getDocument().getId(), k -> new java.util.ArrayList<>())
                    .add(categoryMapper.toCategoryResponse(dc.getCategory()));
        }

        java.util.Set<Integer> starredDocIds = documentStarRepository
                .findStarredDocumentIdsByUserId(user.getId());

        return documents.stream()
                .map(doc -> buildDocumentResponse(
                        doc,
                        currentVersionByDocId.get(doc.getId()),
                        categoriesByDocId.getOrDefault(doc.getId(), List.of()),
                        starredDocIds.contains(doc.getId())
                ))
                .toList();
    }

    private DocumentResponse toDocumentResponse(
            Document document,
            DocumentVersion version
    ) {
        List<CategoryResponse> categories = documentCategoryRepository
                .findAllByDocument_IdOrderByCategory_NameAsc(document.getId())
                .stream()
                .map(DocumentCategory::getCategory)
                .filter(cat -> cat != null && !"DELETED".equalsIgnoreCase(cat.getStatus()))
                .map(categoryMapper::toCategoryResponse)
                .toList();
        return buildDocumentResponse(
                document,
                version,
                categories,
                isStarredByCurrentUser(document.getId())
        );
    }

    private DocumentResponse buildDocumentResponse(
            Document document,
            DocumentVersion version,
            List<CategoryResponse> categories,
            boolean starred
    ) {
        DocumentResponse response =
                documentMapper.toDocumentResponse(document);

        if (version != null) {
            response.setOriginalFilename(version.getOriginalFilename());
            response.setFileSize(version.getFileSize());
            response.setCurrentVersion(version.getVersionNumber());
            response.setNotes(version.getNotes());
            response.setDescription(version.getNotes());
        }

        String docStatus = document.getStatus();
        if ("ACTIVE".equalsIgnoreCase(docStatus)) {
            response.setProcessingStatus("COMPLETED");
            response.setReviewStatus("APPROVED");
        } else if ("PENDING_REVIEW".equalsIgnoreCase(docStatus)) {
            response.setProcessingStatus("COMPLETED");
            response.setReviewStatus("PENDING");
        } else if ("REJECTED".equalsIgnoreCase(docStatus)) {
            response.setProcessingStatus("COMPLETED");
            response.setReviewStatus("REJECTED");
        } else if ("FAILED".equalsIgnoreCase(docStatus)) {
            response.setProcessingStatus("FAILED");
            response.setReviewStatus("NONE");
        } else {
            response.setProcessingStatus("PENDING");
            response.setReviewStatus("NONE");
        }

        response.setCategories(categories);
        response.setStarred(starred);

        return response;
    }

    @Transactional
    public DocumentStarResponse toggleStar(Integer documentId) {
        User user = currentUserService.getCurrentUser();
        Document document = documentAccessService.getAccessibleDocument(documentId, user);

        var existing = documentStarRepository.findByDocument_IdAndUser_Id(documentId, user.getId());
        boolean starred;
        if (existing.isPresent()) {
            documentStarRepository.delete(existing.get());
            starred = false;
        } else {
            documentStarRepository.save(DocumentStar.builder()
                    .document(document)
                    .user(user)
                    .createdAt(LocalDateTime.now())
                    .build());
            starred = true;
        }
        return DocumentStarResponse.builder()
                .documentId(documentId)
                .starred(starred)
                .build();
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> getStarredDocuments() {
        User user = currentUserService.getCurrentUser();
        List<DocumentStar> stars = documentStarRepository.findAllActiveByUserId(user.getId());
        List<Document> accessibleDocs = new java.util.ArrayList<>();
        for (DocumentStar ds : stars) {
            Document doc = ds.getDocument();
            try {
                documentAccessService.getAccessibleDocument(doc.getId(), user);
                accessibleDocs.add(doc);
            } catch (Exception ignored) {
                // Bỏ qua nếu quyền chia sẻ đã hết hạn hoặc tài liệu không còn quyền truy cập
            }
        }
        return toDocumentResponses(accessibleDocs, user);
    }

    @Transactional(readOnly = true)
    public DuplicateCheckResponse checkDuplicateBeforeUpload(MultipartFile file) {
        User user = currentUserService.getCurrentUser();
        validateFile(file);

        String hash = fileStorageService.calculateSHA256(file);
        List<DocumentVersion> exactMatches = documentVersionRepository
                .findCurrentVersionsByUploaderAndSha256(user.getId(), hash);
        if (!exactMatches.isEmpty()) {
            DocumentVersion dv = exactMatches.get(0);
            Document doc = dv.getDocument();
            return DuplicateCheckResponse.builder()
                    .hasDuplicate(true)
                    .matchType("EXACT_FILE")
                    .similarity(1.0)
                    .matchedDocumentId(doc.getId())
                    .matchedDocumentTitle(doc.getTitle())
                    .matchedOriginalFilename(dv.getOriginalFilename())
                    .matchedCurrentVersion(dv.getVersionNumber())
                    .matchedFolderId(doc.getFolder() != null ? doc.getFolder().getId() : null)
                    .matchedSnippet("Tệp có mã kiểm tra SHA-256 trùng khớp 100% với tài liệu đã có.")
                    .matchedUpdatedAt(doc.getUpdatedAt())
                    .build();
        }

        List<Integer> myActiveDocIds = documentRepository
                .findAllByUploader_IdAndDeletedFalseOrderByUploadedAtDesc(user.getId())
                .stream()
                .filter(d -> "ACTIVE".equalsIgnoreCase(d.getStatus()))
                .map(Document::getId)
                .toList();

        if (myActiveDocIds.isEmpty()) {
            return DuplicateCheckResponse.builder()
                    .hasDuplicate(false)
                    .matchType("NONE")
                    .similarity(0.0)
                    .build();
        }

        List<TextChunk> activeChunks = textChunkRepository.findActiveChunksByDocumentIds(myActiveDocIds);
        if (activeChunks.isEmpty()) {
            return DuplicateCheckResponse.builder()
                    .hasDuplicate(false)
                    .matchType("NONE")
                    .similarity(0.0)
                    .build();
        }

        List<AiChunkCandidate> candidates = new java.util.ArrayList<>();
        for (TextChunk tc : activeChunks) {
            var ver = tc.getExtractedContent().getDocumentVersion();
            var doc = ver.getDocument();
            candidates.add(AiChunkCandidate.builder()
                    .chunkId(tc.getId())
                    .documentId(doc.getId())
                    .documentTitle(doc.getTitle())
                    .versionId(ver.getId())
                    .sequenceNumber(tc.getSequenceNumber())
                    .content(tc.getContent())
                    .page(1)
                    .build());
        }

        String tempPath = fileStorageService.storeFile(file);
        try {
            AiCheckDuplicateResponse aiRes = aiServiceClient.checkDuplicate(
                    AiCheckDuplicateRequest.builder()
                            .storagePath(tempPath)
                            .originalFilename(file.getOriginalFilename())
                            .chunks(candidates)
                            .build()
            );
            if (aiRes != null && Boolean.TRUE.equals(aiRes.getIsSimilar()) && aiRes.getMatchedDocumentId() != null) {
                Document matchedDoc = documentRepository.findByIdAndDeletedFalse(aiRes.getMatchedDocumentId()).orElse(null);
                if (matchedDoc != null) {
                    DocumentVersion matchedVer = documentVersionRepository
                            .findByDocument_IdAndIsCurrentTrue(matchedDoc.getId())
                            .orElse(null);
                    return DuplicateCheckResponse.builder()
                            .hasDuplicate(true)
                            .matchType("SIMILAR_CONTENT")
                            .similarity(aiRes.getSimilarity() != null ? aiRes.getSimilarity() : 0.8)
                            .matchedDocumentId(matchedDoc.getId())
                            .matchedDocumentTitle(matchedDoc.getTitle())
                            .matchedOriginalFilename(matchedVer != null ? matchedVer.getOriginalFilename() : null)
                            .matchedCurrentVersion(matchedVer != null ? matchedVer.getVersionNumber() : 1)
                            .matchedFolderId(matchedDoc.getFolder() != null ? matchedDoc.getFolder().getId() : null)
                            .matchedSnippet(aiRes.getMatchedSnippet())
                            .matchedUpdatedAt(matchedDoc.getUpdatedAt())
                            .build();
                }
            }
        } finally {
            fileStorageService.deleteFile(tempPath);
        }

        return DuplicateCheckResponse.builder()
                .hasDuplicate(false)
                .matchType("NONE")
                .similarity(0.0)
                .build();
    }

    private boolean isStarredByCurrentUser(Integer documentId) {
        try {
            User u = currentUserService.getCurrentUser();
            return u != null && documentStarRepository.existsByDocument_IdAndUser_Id(documentId, u.getId());
        } catch (Exception ignored) {
            return false;
        }
    }

    private DocumentResponse toDocumentResponse(Document document) {

        DocumentVersion version = documentVersionRepository
                .findByDocument_IdAndIsCurrentTrue(document.getId())
                .orElse(null);

        if (version == null) {
            return documentMapper.toDocumentResponse(document);
        }

        return toDocumentResponse(document, version);
    }

    private void validateFile(MultipartFile file) {

        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_FILE);
        }

        String filename = file.getOriginalFilename();

        if (filename == null || filename.isBlank()) {
            throw new AppException(ErrorCode.INVALID_FILE);
        }

        if (filename.contains("/") || filename.contains("\\")) {
            throw new AppException(ErrorCode.INVALID_FILE);
        }

        String lower = filename.toLowerCase();
        int dotIdx = lower.lastIndexOf('.');
        String ext = dotIdx >= 0 ? lower.substring(dotIdx + 1) : "";
        if (java.util.Set.of("html", "htm", "xhtml", "svg", "js", "mjs", "exe", "bat", "cmd", "sh", "ps1", "php", "jsp", "asp", "aspx").contains(ext)) {
            throw new AppException(ErrorCode.INVALID_FILE);
        }

        if (file.getSize() > 20L * 1024 * 1024) {
            throw new AppException(ErrorCode.FILE_TOO_LARGE);
        }
    }
}