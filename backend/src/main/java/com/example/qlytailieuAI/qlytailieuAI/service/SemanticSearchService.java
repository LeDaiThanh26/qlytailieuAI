package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiChunkCandidate;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiSemanticSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.SemanticSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSemanticSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSemanticSearchResult;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.mapper.CategoryMapper;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.TextChunkRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class SemanticSearchService {

    private final DocumentRepository documentRepository;
    private final DocumentCategoryRepository documentCategoryRepository;
    private final CategoryMapper categoryMapper;
    private final TextChunkRepository textChunkRepository;
    private final AiServiceClient aiServiceClient;

    public List<AiSemanticSearchResult> search(
            SemanticSearchRequest request,
            User user
    ) {

        // Bước 1: Lấy các tài liệu người dùng có quyền truy cập (kết hợp bộ lọc thư mục, định dạng, danh mục nếu có).
        List<Integer> accessibleIds;

        boolean hasFolderFilter = request.getFolderId() != null;
        boolean hasFormatFilter = request.getFormat() != null && !request.getFormat().trim().isEmpty();
        boolean hasCategoryFilter = request.getCategoryId() != null;

        if (!hasFolderFilter && !hasFormatFilter && !hasCategoryFilter) {
            accessibleIds = documentRepository.findAccessibleIds(user.getId());
        } else {
            accessibleIds = documentRepository
                    .searchAccessible(
                            user.getId(),
                            null,
                            request.getFolderId(),
                            hasFormatFilter ? request.getFormat().trim() : null,
                            request.getCategoryId(),
                            PageRequest.of(0, 10000)
                    )
                    .getContent()
                    .stream()
                    .filter(document -> "ACTIVE".equalsIgnoreCase(document.getStatus()))
                    .map(document -> document.getId())
                    .toList();
        }

        Set<Integer> allowedIds = new HashSet<>(accessibleIds);

        // Bước 2: Nếu người dùng chỉ định documentIds, kiểm tra tất cả ID đều thuộc phạm vi được phép.
        if (request.getDocumentIds() != null && !request.getDocumentIds().isEmpty()) {
            if (!allowedIds.containsAll(request.getDocumentIds())) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
            allowedIds.retainAll(request.getDocumentIds());
        }

        // Không có tài liệu nào được phép tìm kiếm.
        if (allowedIds.isEmpty()) {
            return List.of();
        }

        // Bước 3: Lấy các đoạn văn bản (Text Chunks) của phiên bản hiện hành thuộc các tài liệu được phép
        List<TextChunk> activeChunks = textChunkRepository
                .findActiveChunksByDocumentIds(new ArrayList<>(allowedIds));

        if (activeChunks.isEmpty()) {
            log.info("Không tìm thấy chunk nào thuộc {} tài liệu được phép", allowedIds.size());
            return List.of();
        }

        Map<Integer, String> titleMap = new HashMap<>();
        List<AiChunkCandidate> chunkCandidates = new ArrayList<>();

        for (TextChunk tc : activeChunks) {
            var doc = tc.getExtractedContent().getDocumentVersion().getDocument();
            var ver = tc.getExtractedContent().getDocumentVersion();
            var loc = ChunkLocationHelper.resolveLocation(tc);
            titleMap.put(doc.getId(), doc.getTitle());

            chunkCandidates.add(AiChunkCandidate.builder()
                    .chunkId(tc.getId())
                    .documentId(doc.getId())
                    .documentTitle(doc.getTitle())
                    .versionId(ver.getId())
                    .sequenceNumber(tc.getSequenceNumber())
                    .content(tc.getContent())
                    .page(loc.page() != null ? loc.page() : 0)
                    .build());
        }

        // Bước 4: Gửi truy vấn và danh sách chunks ứng viên sang AI Service
        AiSemanticSearchRequest aiRequest = AiSemanticSearchRequest.builder()
                .query(request.getQuery().trim())
                .documentIds(new ArrayList<>(allowedIds))
                .chunks(chunkCandidates)
                .topK(request.getTopK() == null ? 10 : request.getTopK())
                .build();

        AiSemanticSearchResponse response;
        try {
            response = aiServiceClient.semanticSearch(aiRequest);
        } catch (Exception ex) {
            log.warn("AI Service semantic search gặp sự cố ({}), kích hoạt fallback khớp từ khóa cục bộ", ex.getMessage());
            response = fallbackSearch(request.getQuery().trim(), chunkCandidates, request.getTopK());
        }

        if (response == null || response.getResults() == null) {
            return List.of();
        }

        // Bước 5: Lọc kết quả và gắn tiêu đề tài liệu + danh mục
        List<AiSemanticSearchResult> filtered = response.getResults()
                .stream()
                .filter(result ->
                        result.getDocumentId() != null
                                && allowedIds.contains(result.getDocumentId())
                )
                .toList();

        List<Integer> resultDocIds = filtered.stream()
                .map(AiSemanticSearchResult::getDocumentId)
                .distinct()
                .toList();
        Map<Integer, List<CategoryResponse>> categoryMap = resultDocIds.isEmpty()
                ? Map.of()
                : documentCategoryRepository.findAllByDocument_IdIn(resultDocIds).stream()
                        .filter(dc -> dc.getCategory() != null
                                && !"DELETED".equalsIgnoreCase(dc.getCategory().getStatus()))
                        .collect(Collectors.groupingBy(
                                dc -> dc.getDocument().getId(),
                                Collectors.mapping(
                                        dc -> categoryMapper.toCategoryResponse(dc.getCategory()),
                                        Collectors.toList()
                                )
                        ));

        return filtered.stream()
                .peek(result -> {
                    if (result.getDocumentTitle() == null || result.getDocumentTitle().isBlank()) {
                        result.setDocumentTitle(titleMap.getOrDefault(result.getDocumentId(), "Tài liệu"));
                    }
                    result.setCategories(categoryMap.getOrDefault(result.getDocumentId(), List.of()));
                })
                .toList();
    }

    private AiSemanticSearchResponse fallbackSearch(String query, List<AiChunkCandidate> chunks, Integer topK) {
        String[] tokens = query.toLowerCase().split("\\s+");
        List<AiSemanticSearchResult> results = new ArrayList<>();
        int limit = (topK == null || topK < 1) ? 10 : topK;

        for (AiChunkCandidate c : chunks) {
            if (c.getContent() == null) continue;
            String lowerContent = c.getContent().toLowerCase();
            int matched = 0;
            for (String tok : tokens) {
                if (tok.length() > 1 && lowerContent.contains(tok)) {
                    matched++;
                }
            }
            if (matched > 0) {
                float score = Math.min(0.99f, 0.40f + 0.50f * ((float) matched / tokens.length));
                results.add(AiSemanticSearchResult.builder()
                        .documentId(c.getDocumentId())
                        .documentTitle(c.getDocumentTitle())
                        .versionId(c.getVersionId())
                        .chunkId(c.getChunkId())
                        .content(c.getContent())
                        .score(score)
                        .page(c.getPage())
                        .build());
            }
        }

        results.sort((a, b) -> Float.compare(b.getScore(), a.getScore()));
        if (results.size() > limit) {
            results = results.subList(0, limit);
        }
        return AiSemanticSearchResponse.builder().results(results).build();
    }
}
