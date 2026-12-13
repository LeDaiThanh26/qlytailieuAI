package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentShareRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class DocumentAccessService {

    private final DocumentRepository documentRepository;
    private final DocumentShareRepository documentShareRepository;
    private final CurrentUserService currentUserService;

    public Document getAccessibleDocument(Integer documentId, User user) {

        Document document = documentRepository
                .findByIdAndDeletedFalse(documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );

        boolean isOwner = document.getUploader() != null
                && document.getUploader().getId().equals(user.getId());

        boolean isShared = documentShareRepository
                .hasActiveShare(documentId, user.getId(), LocalDateTime.now());

        boolean isAdmin = currentUserService.isAdmin();

        if (!isOwner && !isShared && !isAdmin) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        if (!isOwner && !isAdmin
                && ("PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus()))) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return document;
    }
}
