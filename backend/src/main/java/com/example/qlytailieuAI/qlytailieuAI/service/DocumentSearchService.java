package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.PageResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategory;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.mapper.CategoryMapper;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentStarRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DocumentSearchService {

    private final DocumentRepository documentRepository;
    private final DocumentCategoryRepository documentCategoryRepository;
    private final DocumentStarRepository documentStarRepository;
    private final CategoryMapper categoryMapper;

    public PageResponse<DocumentSearchResponse> search(
            String q,
            Integer folderId,
            String format,
            Integer categoryId,
            int page,
            int size,
            User user
    ) {

        Page<Document> result = documentRepository.searchAccessible(
                user.getId(),
                StringUtils.hasText(q) ? q.trim() : null,
                folderId,
                StringUtils.hasText(format) ? format.trim() : null,
                categoryId,
                PageRequest.of(page, size)
        );

        List<Integer> docIds = result.getContent().stream().map(Document::getId).toList();
        Map<Integer, List<CategoryResponse>> categoryMap = docIds.isEmpty()
                ? Map.of()
                : documentCategoryRepository.findAllByDocument_IdIn(docIds).stream()
                        .filter(dc -> dc.getCategory() != null
                                && !"DELETED".equalsIgnoreCase(dc.getCategory().getStatus()))
                        .collect(Collectors.groupingBy(
                                dc -> dc.getDocument().getId(),
                                Collectors.mapping(
                                        dc -> categoryMapper.toCategoryResponse(dc.getCategory()),
                                        Collectors.toList()
                                )
                        ));

        Set<Integer> starredIds = docIds.isEmpty()
                ? Set.of()
                : documentStarRepository.findStarredDocumentIdsByUserId(user.getId());

        return PageResponse.<DocumentSearchResponse>builder()
                .content(result.getContent()
                        .stream()
                        .map(doc -> toDto(
                                doc,
                                categoryMap.getOrDefault(doc.getId(), List.of()),
                                starredIds.contains(doc.getId())
                        ))
                        .toList())
                .page(result.getNumber())
                .size(result.getSize())
                .totalElements(result.getTotalElements())
                .totalPages(result.getTotalPages())
                .last(result.isLast())
                .build();
    }

    private DocumentSearchResponse toDto(
            Document document,
            List<CategoryResponse> categories,
            boolean starred
    ) {

        return DocumentSearchResponse.builder()
                .id(document.getId())
                .title(document.getTitle())
                .documentType(document.getDocumentType())
                .status(document.getStatus())
                .folderId(
                        document.getFolder() == null
                                ? null
                                : document.getFolder().getId()
                )
                .folderName(
                        document.getFolder() == null
                                ? null
                                : document.getFolder().getName()
                )
                .uploaderId(
                        document.getUploader() == null
                                ? null
                                : document.getUploader().getId()
                )
                .uploaderName(
                        document.getUploader() == null
                                ? null
                                : document.getUploader().getFullName()
                )
                .categories(categories)
                .starred(starred)
                .uploadedAt(document.getUploadedAt())
                .updatedAt(document.getUpdatedAt())
                .build();
    }
}