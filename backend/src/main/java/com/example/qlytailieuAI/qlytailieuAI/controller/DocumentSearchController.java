package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.CompareDocumentsRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCopilotRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCrossSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.KnowledgeGraphRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.SemanticSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSemanticSearchResult;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCompareResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentContentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCopilotResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCrossSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentMindMapResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentSummaryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentVersionDiffResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.KnowledgeGraphResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.PageResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.service.CurrentUserService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentContentService;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentSearchService;
import com.example.qlytailieuAI.qlytailieuAI.service.SemanticSearchService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping
@RequiredArgsConstructor
public class DocumentSearchController {

    private final CurrentUserService currentUserService;
    private final DocumentSearchService documentSearchService;
    private final DocumentContentService documentContentService;
    private final SemanticSearchService semanticSearchService;

    @GetMapping("/search/documents")
    public ApiResponse<PageResponse<DocumentSearchResponse>> search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer folderId,
            @RequestParam(required = false) String format,
            @RequestParam(required = false) Integer categoryId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {

        if (page < 0 || size < 1 || size > 100) {
            throw new IllegalArgumentException(
                    "page phải >= 0; size phải từ 1 đến 100"
            );
        }

        User user = currentUserService.getCurrentUser();

        PageResponse<DocumentSearchResponse> result =
                documentSearchService.search(
                        q,
                        folderId,
                        format,
                        categoryId,
                        page,
                        size,
                        user
                );

        return ApiResponse.<PageResponse<DocumentSearchResponse>>builder()
                .code(1000)
                .message("Tìm kiếm tài liệu thành công")
                .data(result)
                .build();
    }

    @GetMapping("/documents/{documentId}/content")
    public ApiResponse<DocumentContentResponse> getContent(
            @PathVariable Integer documentId
    ) {

        User user = currentUserService.getCurrentUser();

        DocumentContentResponse result =
                documentContentService.getCurrentContent(
                        documentId,
                        user
                );

        return ApiResponse.<DocumentContentResponse>builder()
                .code(1000)
                .message("Lấy nội dung tài liệu thành công")
                .data(result)
                .build();
    }

    @GetMapping("/documents/{documentId}/summary")
    public ApiResponse<DocumentSummaryResponse> getSummary(
            @PathVariable Integer documentId
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentSummaryResponse result = documentContentService.getCachedSummary(documentId, user);
        return ApiResponse.<DocumentSummaryResponse>builder()
                .code(1000)
                .message("Lấy tóm tắt tài liệu thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/{documentId}/summary")
    public ApiResponse<DocumentSummaryResponse> summarizeDocument(
            @PathVariable Integer documentId,
            @RequestParam(defaultValue = "false") boolean refresh
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentSummaryResponse result = documentContentService.summarizeDocument(documentId, user, refresh);
        return ApiResponse.<DocumentSummaryResponse>builder()
                .code(1000)
                .message("Tóm tắt tài liệu bằng AI thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/compare")
    public ApiResponse<DocumentCompareResponse> compareDocuments(
            @Valid @RequestBody CompareDocumentsRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentCompareResponse result = documentContentService.compareDocuments(
                request.getDocAId(),
                request.getDocBId(),
                request.getFocus(),
                user
        );
        return ApiResponse.<DocumentCompareResponse>builder()
                .code(1000)
                .message("So sánh tài liệu bằng AI thành công")
                .data(result)
                .build();
    }

    @GetMapping("/documents/{documentId}/versions/compare")
    public ApiResponse<DocumentVersionDiffResponse> compareVersions(
            @PathVariable Integer documentId,
            @RequestParam Integer baseVersionId,
            @RequestParam Integer targetVersionId
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentVersionDiffResponse result = documentContentService.compareVersions(
                documentId,
                baseVersionId,
                targetVersionId,
                user
        );
        return ApiResponse.<DocumentVersionDiffResponse>builder()
                .code(1000)
                .message("So sánh phiên bản thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/{documentId}/copilot")
    public ApiResponse<DocumentCopilotResponse> copilot(
            @PathVariable Integer documentId,
            @Valid @RequestBody DocumentCopilotRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentCopilotResponse result = documentContentService.copilot(documentId, request, user);
        return ApiResponse.<DocumentCopilotResponse>builder()
                .code(1000)
                .message("Phân tích đoạn văn bản thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/knowledge-graph")
    public ApiResponse<KnowledgeGraphResponse> knowledgeGraph(
            @RequestBody(required = false) KnowledgeGraphRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        KnowledgeGraphResponse result = documentContentService.buildKnowledgeGraph(request, user);
        return ApiResponse.<KnowledgeGraphResponse>builder()
                .code(1000)
                .message("Xây dựng bản đồ tri thức thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/{documentId}/mind-map")
    public ApiResponse<DocumentMindMapResponse> mindMap(
            @PathVariable Integer documentId
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentMindMapResponse result = documentContentService.buildMindMap(documentId, user);
        return ApiResponse.<DocumentMindMapResponse>builder()
                .code(1000)
                .message("Tạo sơ đồ tư duy tài liệu thành công")
                .data(result)
                .build();
    }

    @PostMapping("/documents/{documentId}/cross-search")
    public ApiResponse<DocumentCrossSearchResponse> crossSearch(
            @PathVariable Integer documentId,
            @Valid @RequestBody DocumentCrossSearchRequest request
    ) {
        User user = currentUserService.getCurrentUser();
        DocumentCrossSearchResponse result = documentContentService.crossSearch(documentId, request, user);
        return ApiResponse.<DocumentCrossSearchResponse>builder()
                .code(1000)
                .message("Tìm chéo tài liệu thành công")
                .data(result)
                .build();
    }

    @PostMapping("/search/semantic")
    public ApiResponse<List<AiSemanticSearchResult>> semanticSearch(
            @Valid @RequestBody SemanticSearchRequest request
    ) {

        User user = currentUserService.getCurrentUser();

        List<AiSemanticSearchResult> result =
                semanticSearchService.search(request, user);

        return ApiResponse.<List<AiSemanticSearchResult>>builder()
                .code(1000)
                .message("Tìm kiếm ngữ nghĩa thành công")
                .data(result)
                .build();
    }
}