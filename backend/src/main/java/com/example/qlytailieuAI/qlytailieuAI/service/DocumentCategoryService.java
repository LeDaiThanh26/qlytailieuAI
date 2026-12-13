package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.AssignCategoriesRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Category;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategory;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.mapper.CategoryMapper;
import com.example.qlytailieuAI.qlytailieuAI.repository.CategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class DocumentCategoryService {

    DocumentRepository documentRepository;
    CategoryRepository categoryRepository;
    DocumentCategoryRepository documentCategoryRepository;
    CategoryMapper categoryMapper;
    CurrentUserService currentUserService;

    private static final String ACTIVE = "ACTIVE";

    @Transactional
    public List<CategoryResponse> assignCategories(
            Integer documentId,
            AssignCategoriesRequest request
    ) {
        User currentUser = currentUserService.getCurrentUser();

        Document document = documentRepository.findById(documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );

        if (Boolean.TRUE.equals(document.getDeleted())) {
            throw new AppException(ErrorCode.DOCUMENT_NOT_EXISTED);
        }

        if ((document.getUploader() == null
                || !document.getUploader().getId().equals(currentUser.getId()))
                && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        if (("PENDING_REVIEW".equalsIgnoreCase(document.getStatus())
                || "REJECTED".equalsIgnoreCase(document.getStatus()))
                && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        List<Integer> categoryIds = request.getCategoryIds();

        Set<Integer> uniqueIds = new HashSet<>(categoryIds);

        if (uniqueIds.size() != categoryIds.size()) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        List<Category> categories = categoryRepository.findAllById(categoryIds);

        if (categories.size() != categoryIds.size()
                || categories.stream().anyMatch(
                        category -> !ACTIVE.equals(category.getStatus())
                )) {
            throw new AppException(ErrorCode.CATEGORY_NOT_EXISTED);
        }

        documentCategoryRepository.deleteByDocumentId(documentId);
        documentCategoryRepository.flush();

        if (!categories.isEmpty()) {
            List<DocumentCategory> documentCategories = categories.stream()
                    .map(category -> DocumentCategory.builder()
                            .document(document)
                            .category(category)
                            .build())
                    .toList();

            documentCategoryRepository.saveAll(documentCategories);
        }

        return categories.stream()
                .map(categoryMapper::toCategoryResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<CategoryResponse> getDocumentCategories(Integer documentId) {
        User currentUser = currentUserService.getCurrentUser();

        Document document = documentRepository.findById(documentId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_NOT_EXISTED)
                );

        if (Boolean.TRUE.equals(document.getDeleted())) {
            throw new AppException(ErrorCode.DOCUMENT_NOT_EXISTED);
        }

        if ((document.getUploader() == null
                || !document.getUploader().getId().equals(currentUser.getId()))
                && !currentUserService.isAdmin()) {
            throw new AppException(ErrorCode.FORBIDDEN);
        }

        return documentCategoryRepository
                .findAllByDocument_IdOrderByCategory_NameAsc(documentId)
                .stream()
                .map(DocumentCategory::getCategory)
                .map(categoryMapper::toCategoryResponse)
                .toList();
    }
}