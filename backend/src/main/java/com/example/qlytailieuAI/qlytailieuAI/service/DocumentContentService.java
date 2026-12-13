package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiChunkCandidate;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCompareRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCopilotRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCrossSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiKnowledgeGraphRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiMindMapRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiSummaryRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiVersionDiffRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCopilotRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.DocumentCrossSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.KnowledgeGraphRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCompareResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCopilotResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCrossSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiKnowledgeGraphResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiMindMapResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSummaryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiVersionDiffResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCompareResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentVersionDiffResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentContentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCopilotResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentCrossSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentMindMapResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentSummaryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.KnowledgeGraphResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentCategory;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.entity.ExtractedContent;
import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentVersionRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ExtractedContentRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.TextChunkRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DocumentContentService {

    private final DocumentAccessService accessService;
    private final DocumentRepository documentRepository;
    private final DocumentCategoryRepository documentCategoryRepository;
    private final DocumentVersionRepository versionRepository;
    private final ExtractedContentRepository extractedContentRepository;
    private final TextChunkRepository textChunkRepository;
    private final AiServiceClient aiServiceClient;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public DocumentContentResponse getCurrentContent(
            Integer documentId,
            User user
    ) {

        // Bước 1: Kiểm tra quyền truy cập tài liệu.
        Document document = accessService
                .getAccessibleDocument(documentId, user);

        // Bước 2: Lấy phiên bản hiện tại của tài liệu.
        DocumentVersion version = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(
                        documentId
                )
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED)
                );

        // Bước 3: Lấy nội dung đã trích xuất từ phiên bản đó.
        ExtractedContent extracted = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElseThrow(() ->
                        new AppException(ErrorCode.DOCUMENT_CONTENT_NOT_EXISTED)
                );

        // Bước 4: Trả dữ liệu về client.
        return DocumentContentResponse.builder()
                .documentId(document.getId())
                .documentTitle(document.getTitle())
                .versionId(version.getId())
                .versionNumber(version.getVersionNumber())
                .originalFilename(version.getOriginalFilename())
                .content(extracted.getContent())
                .extractionMethod(extracted.getExtractionMethod())
                .language(extracted.getLanguage())
                .extractedAt(extracted.getCreatedAt())
                .build();
    }

    @Transactional(readOnly = true)
    public DocumentSummaryResponse getCachedSummary(Integer documentId, User user) {
        Document document = accessService.getAccessibleDocument(documentId, user);
        DocumentVersion version = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));
        ExtractedContent extracted = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElse(null);
        if (extracted == null || extracted.getSummary() == null || extracted.getSummary().isBlank()) {
            return null;
        }
        return parseCachedSummary(document.getId(), version.getId(), extracted);
    }

    @Transactional
    public DocumentSummaryResponse summarizeDocument(Integer documentId, User user, boolean refresh) {
        Document document = accessService.getAccessibleDocument(documentId, user);
        DocumentVersion version = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));
        ExtractedContent extracted = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_CONTENT_NOT_EXISTED));

        if (!refresh && extracted.getSummary() != null && !extracted.getSummary().isBlank()) {
            DocumentSummaryResponse cached = parseCachedSummary(document.getId(), version.getId(), extracted);
            if (cached != null) {
                return cached;
            }
        }

        AiSummaryResponse aiRes = aiServiceClient.summarizeDocument(
                AiSummaryRequest.builder()
                        .documentId(document.getId())
                        .title(document.getTitle())
                        .content(extracted.getContent() != null ? extracted.getContent() : "")
                        .build()
        );
        if (aiRes == null || aiRes.getSummary() == null || aiRes.getSummary().isBlank()) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        try {
            extracted.setSummary(objectMapper.writeValueAsString(aiRes));
            extractedContentRepository.save(extracted);
        } catch (Exception ignored) {
        }

        return DocumentSummaryResponse.builder()
                .documentId(document.getId())
                .versionId(version.getId())
                .summary(aiRes.getSummary())
                .keyPoints(aiRes.getKeyPoints() != null ? aiRes.getKeyPoints() : List.of())
                .suggestedQuestions(aiRes.getSuggestedQuestions() != null ? aiRes.getSuggestedQuestions() : List.of())
                .generatedAt(extracted.getCreatedAt())
                .build();
    }

    private DocumentSummaryResponse parseCachedSummary(Integer docId, Integer versionId, ExtractedContent extracted) {
        try {
            AiSummaryResponse parsed = objectMapper.readValue(extracted.getSummary(), AiSummaryResponse.class);
            if (parsed != null && parsed.getSummary() != null && !parsed.getSummary().isBlank()) {
                return DocumentSummaryResponse.builder()
                        .documentId(docId)
                        .versionId(versionId)
                        .summary(parsed.getSummary())
                        .keyPoints(parsed.getKeyPoints() != null ? parsed.getKeyPoints() : List.of())
                        .suggestedQuestions(parsed.getSuggestedQuestions() != null ? parsed.getSuggestedQuestions() : List.of())
                        .generatedAt(extracted.getCreatedAt())
                        .build();
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    @Transactional(readOnly = true)
    public DocumentCompareResponse compareDocuments(Integer docAId, Integer docBId, String focus, User user) {
        if (docAId == null || docBId == null || docAId.equals(docBId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        Document docA = accessService.getAccessibleDocument(docAId, user);
        Document docB = accessService.getAccessibleDocument(docBId, user);

        ExtractedContent contentA = getLatestExtractedOrThrow(docA.getId());
        ExtractedContent contentB = getLatestExtractedOrThrow(docB.getId());

        AiCompareResponse aiRes = aiServiceClient.compareDocuments(
                AiCompareRequest.builder()
                        .docA(AiCompareRequest.DocInput.builder()
                                .documentId(docA.getId())
                                .title(docA.getTitle())
                                .content(contentA.getContent() != null ? contentA.getContent() : "")
                                .build())
                        .docB(AiCompareRequest.DocInput.builder()
                                .documentId(docB.getId())
                                .title(docB.getTitle())
                                .content(contentB.getContent() != null ? contentB.getContent() : "")
                                .build())
                        .focus(focus != null ? focus.trim() : null)
                        .build()
        );

        if (aiRes == null || aiRes.getOverview() == null || aiRes.getOverview().isBlank()) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return DocumentCompareResponse.builder()
                .docAId(docA.getId())
                .docATitle(docA.getTitle())
                .docBId(docB.getId())
                .docBTitle(docB.getTitle())
                .overview(aiRes.getOverview())
                .similarities(aiRes.getSimilarities() != null ? aiRes.getSimilarities() : List.of())
                .keyDifferences(aiRes.getKeyDifferences() != null ? aiRes.getKeyDifferences() : List.of())
                .criteriaTable(aiRes.getCriteriaTable() != null ? aiRes.getCriteriaTable() : List.of())
                .recommendation(aiRes.getRecommendation() != null ? aiRes.getRecommendation() : "")
                .build();
    }

    @Transactional(readOnly = true)
    public DocumentVersionDiffResponse compareVersions(
            Integer documentId,
            Integer baseVersionId,
            Integer targetVersionId,
            User user
    ) {
        if (documentId == null || baseVersionId == null || targetVersionId == null || baseVersionId.equals(targetVersionId)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        Document document = accessService.getAccessibleDocument(documentId, user);
        DocumentVersion baseVer = versionRepository.findByIdAndDocument_Id(baseVersionId, documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));
        DocumentVersion targetVer = versionRepository.findByIdAndDocument_Id(targetVersionId, documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));

        String baseContent = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(baseVer.getId())
                .map(ExtractedContent::getContent)
                .orElse(null);
        String targetContent = extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(targetVer.getId())
                .map(ExtractedContent::getContent)
                .orElse(null);

        AiVersionDiffResponse aiRes = aiServiceClient.diffVersions(
                AiVersionDiffRequest.builder()
                        .documentTitle(document.getTitle())
                        .oldVersion(AiVersionDiffRequest.VersionSide.builder()
                                .versionId(baseVer.getId())
                                .versionNumber(baseVer.getVersionNumber())
                                .fileName(baseVer.getOriginalFilename())
                                .storagePath(baseVer.getStoragePath())
                                .content(baseContent)
                                .build())
                        .newVersion(AiVersionDiffRequest.VersionSide.builder()
                                .versionId(targetVer.getId())
                                .versionNumber(targetVer.getVersionNumber())
                                .fileName(targetVer.getOriginalFilename())
                                .storagePath(targetVer.getStoragePath())
                                .content(targetContent)
                                .build())
                        .build()
        );

        if (aiRes == null || aiRes.getChangelogSummary() == null) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return DocumentVersionDiffResponse.builder()
                .documentId(document.getId())
                .documentTitle(document.getTitle())
                .baseVersion(toVersionMeta(baseVer))
                .targetVersion(toVersionMeta(targetVer))
                .changelogSummary(aiRes.getChangelogSummary())
                .keyChanges(aiRes.getKeyChanges() != null ? aiRes.getKeyChanges() : List.of())
                .impactLevel(aiRes.getImpactLevel() != null ? aiRes.getImpactLevel() : "MINOR")
                .stats(aiRes.getStats())
                .diffLines(aiRes.getDiffLines() != null ? aiRes.getDiffLines() : List.of())
                .build();
    }

    private DocumentVersionDiffResponse.VersionMeta toVersionMeta(DocumentVersion v) {
        return DocumentVersionDiffResponse.VersionMeta.builder()
                .versionId(v.getId())
                .versionNumber(v.getVersionNumber())
                .fileName(v.getOriginalFilename())
                .notes(v.getNotes())
                .fileSize(v.getFileSize())
                .createdAt(v.getCreatedAt())
                .build();
    }

    @Transactional(readOnly = true)
    public DocumentCopilotResponse copilot(Integer documentId, DocumentCopilotRequest request, User user) {
        Document document = accessService.getAccessibleDocument(documentId, user);
        String action = request.getAction() != null ? request.getAction().trim().toUpperCase() : "EXPLAIN";
        if (!List.of("EXPLAIN", "TRANSLATE", "ASK").contains(action)) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }
        if ("ASK".equals(action) && (request.getQuestion() == null || request.getQuestion().isBlank())) {
            throw new AppException(ErrorCode.INVALID_REQUEST);
        }

        String documentContent = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .flatMap(v -> extractedContentRepository.findTopByDocumentVersion_IdOrderByCreatedAtDesc(v.getId()))
                .map(ExtractedContent::getContent)
                .orElse("");

        AiCopilotResponse aiRes = aiServiceClient.runCopilot(
                AiCopilotRequest.builder()
                        .documentId(document.getId())
                        .title(document.getTitle())
                        .selectedText(request.getSelectedText().trim())
                        .documentContent(documentContent)
                        .action(action)
                        .question(request.getQuestion() != null ? request.getQuestion().trim() : null)
                        .targetLang(request.getTargetLang() != null ? request.getTargetLang().trim() : "auto")
                        .history(request.getHistory() != null ? request.getHistory() : List.of())
                        .build()
        );

        if (aiRes == null || aiRes.getAnswer() == null || aiRes.getAnswer().isBlank()) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return DocumentCopilotResponse.builder()
                .documentId(document.getId())
                .documentTitle(document.getTitle())
                .action(action)
                .answer(aiRes.getAnswer())
                .detectedLanguage(aiRes.getDetectedLanguage())
                .targetLanguage(aiRes.getTargetLanguage())
                .suggestedFollowUps(aiRes.getSuggestedFollowUps() != null ? aiRes.getSuggestedFollowUps() : List.of())
                .build();
    }

    @Transactional(readOnly = true)
    public KnowledgeGraphResponse buildKnowledgeGraph(KnowledgeGraphRequest request, User user) {
        int limit = request != null && request.getMaxDocuments() != null
                ? Math.max(1, Math.min(25, request.getMaxDocuments()))
                : 25;
        Integer folderId = request != null ? request.getFolderId() : null;
        Integer categoryId = request != null ? request.getCategoryId() : null;
        Set<Integer> filterDocIds = (request != null && request.getDocumentIds() != null && !request.getDocumentIds().isEmpty())
                ? new HashSet<>(request.getDocumentIds())
                : null;

        List<Document> accessibleDocs = documentRepository
                .searchAccessible(user.getId(), null, folderId, null, categoryId, PageRequest.of(0, 200))
                .getContent()
                .stream()
                .filter(d -> "ACTIVE".equalsIgnoreCase(d.getStatus()))
                .filter(d -> filterDocIds == null || filterDocIds.contains(d.getId()))
                .limit(limit)
                .toList();

        if (accessibleDocs.isEmpty()) {
            return KnowledgeGraphResponse.builder()
                    .overview("Chưa có tài liệu nào sẵn sàng để xây dựng bản đồ tri thức.")
                    .documents(List.of())
                    .clusters(List.of())
                    .concepts(List.of())
                    .relations(List.of())
                    .build();
        }

        List<Integer> docIds = accessibleDocs.stream().map(Document::getId).toList();
        Map<Integer, List<String>> catMap = documentCategoryRepository.findAllByDocument_IdIn(docIds).stream()
                .filter(dc -> dc.getCategory() != null && !"DELETED".equalsIgnoreCase(dc.getCategory().getStatus()))
                .collect(Collectors.groupingBy(
                        dc -> dc.getDocument().getId(),
                        Collectors.mapping(dc -> dc.getCategory().getName(), Collectors.toList())
                ));

        Map<Integer, DocumentVersion> currentVersionByDoc = new HashMap<>();
        for (Document doc : accessibleDocs) {
            versionRepository.findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(doc.getId())
                    .ifPresent(v -> currentVersionByDoc.put(doc.getId(), v));
        }

        List<Integer> versionIds = currentVersionByDoc.values().stream().map(DocumentVersion::getId).toList();
        Map<Integer, ExtractedContent> extractedByVersion = new HashMap<>();
        if (!versionIds.isEmpty()) {
            for (ExtractedContent ec : extractedContentRepository.findAllByDocumentVersion_IdIn(versionIds)) {
                if (ec.getDocumentVersion() != null) {
                    extractedByVersion.putIfAbsent(ec.getDocumentVersion().getId(), ec);
                }
            }
        }

        List<KnowledgeGraphResponse.DocumentNode> docNodes = new ArrayList<>();
        List<AiKnowledgeGraphRequest.DocInput> aiInputs = new ArrayList<>();

        for (Document doc : accessibleDocs) {
            DocumentVersion ver = currentVersionByDoc.get(doc.getId());
            ExtractedContent ec = ver != null ? extractedByVersion.get(ver.getId()) : null;
            String rawContent = ec != null && ec.getContent() != null ? ec.getContent().trim() : "";
            String plainSummary = extractPlainSummary(ec);
            if (rawContent.isBlank() && plainSummary.isBlank()) {
                continue;
            }
            List<String> cats = catMap.getOrDefault(doc.getId(), List.of());
            String shortSummary = !plainSummary.isBlank()
                    ? plainSummary
                    : (rawContent.length() > 220 ? rawContent.substring(0, 220) + "..." : rawContent);

            docNodes.add(KnowledgeGraphResponse.DocumentNode.builder()
                    .id(doc.getId())
                    .title(doc.getTitle())
                    .format(doc.getDocumentType())
                    .categories(cats)
                    .summary(shortSummary)
                    .build());

            aiInputs.add(AiKnowledgeGraphRequest.DocInput.builder()
                    .documentId(doc.getId())
                    .title(doc.getTitle())
                    .format(doc.getDocumentType())
                    .categories(cats)
                    .summary(plainSummary)
                    .excerpt(rawContent.length() > 1100 ? rawContent.substring(0, 1100) : rawContent)
                    .build());
        }

        if (aiInputs.isEmpty()) {
            return KnowledgeGraphResponse.builder()
                    .overview("Các tài liệu hiện tại chưa có nội dung văn bản đã trích xuất để dựng bản đồ tri thức.")
                    .documents(List.of())
                    .clusters(List.of())
                    .concepts(List.of())
                    .relations(List.of())
                    .build();
        }

        AiKnowledgeGraphResponse aiRes = aiServiceClient.buildKnowledgeGraph(
                AiKnowledgeGraphRequest.builder().documents(aiInputs).build()
        );
        if (aiRes == null) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return KnowledgeGraphResponse.builder()
                .overview(aiRes.getOverview() != null ? aiRes.getOverview() : "")
                .documents(docNodes)
                .clusters(aiRes.getClusters() != null ? aiRes.getClusters() : List.of())
                .concepts(aiRes.getConcepts() != null ? aiRes.getConcepts() : List.of())
                .relations(aiRes.getRelations() != null ? aiRes.getRelations() : List.of())
                .build();
    }

    @Transactional(readOnly = true)
    public DocumentMindMapResponse buildMindMap(Integer documentId, User user) {
        Document document = accessService.getAccessibleDocument(documentId, user);
        ExtractedContent extracted = getLatestExtractedOrThrow(document.getId());
        String content = extracted.getContent() != null ? extracted.getContent() : "";

        AiMindMapResponse aiRes = aiServiceClient.buildMindMap(
                AiMindMapRequest.builder()
                        .documentId(document.getId())
                        .title(document.getTitle())
                        .content(content)
                        .build()
        );
        if (aiRes == null || aiRes.getRoot() == null) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return DocumentMindMapResponse.builder()
                .documentId(document.getId())
                .documentTitle(document.getTitle())
                .root(aiRes.getRoot())
                .build();
    }

    @Transactional(readOnly = true)
    public DocumentCrossSearchResponse crossSearch(
            Integer documentId,
            DocumentCrossSearchRequest request,
            User user
    ) {
        Document sourceDoc = accessService.getAccessibleDocument(documentId, user);
        String selectedText = request.getSelectedText().trim();

        String fullSourceText = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .flatMap(v -> extractedContentRepository.findTopByDocumentVersion_IdOrderByCreatedAtDesc(v.getId()))
                .map(ExtractedContent::getContent)
                .orElse("");
        String surrounding = extractSurroundingSnippet(fullSourceText, selectedText);

        List<Integer> otherDocIds = documentRepository.findAccessibleIds(user.getId())
                .stream()
                .filter(id -> !id.equals(documentId))
                .toList();

        if (otherDocIds.isEmpty()) {
            return DocumentCrossSearchResponse.builder()
                    .sourceDocumentId(documentId)
                    .summary("Hiện chưa có tài liệu khác trong kho để đối chiếu.")
                    .matches(List.of())
                    .build();
        }

        List<TextChunk> chunks = textChunkRepository.findActiveChunksByDocumentIds(otherDocIds);
        if (chunks.isEmpty()) {
            return DocumentCrossSearchResponse.builder()
                    .sourceDocumentId(documentId)
                    .summary("Các tài liệu khác trong kho chưa có chỉ mục văn bản để tìm chéo.")
                    .matches(List.of())
                    .build();
        }

        List<AiChunkCandidate> candidates = new ArrayList<>();
        for (TextChunk tc : chunks) {
            var doc = tc.getExtractedContent().getDocumentVersion().getDocument();
            var ver = tc.getExtractedContent().getDocumentVersion();
            var loc = ChunkLocationHelper.resolveLocation(tc);
            candidates.add(AiChunkCandidate.builder()
                    .chunkId(tc.getId())
                    .documentId(doc.getId())
                    .documentTitle(doc.getTitle())
                    .versionId(ver.getId())
                    .sequenceNumber(tc.getSequenceNumber())
                    .content(tc.getContent())
                    .page(loc.page() != null ? loc.page() : 1)
                    .build());
        }

        int topK = request.getTopK() != null ? Math.max(1, Math.min(10, request.getTopK())) : 6;
        AiCrossSearchResponse aiRes = aiServiceClient.crossSearch(
                AiCrossSearchRequest.builder()
                        .sourceDocumentId(sourceDoc.getId())
                        .sourceTitle(sourceDoc.getTitle())
                        .selectedText(selectedText)
                        .surroundingContext(surrounding)
                        .chunks(candidates)
                        .topK(topK)
                        .build()
        );

        if (aiRes == null) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }

        return DocumentCrossSearchResponse.builder()
                .sourceDocumentId(documentId)
                .summary(aiRes.getSummary() != null ? aiRes.getSummary() : "")
                .matches(aiRes.getMatches() != null ? aiRes.getMatches() : List.of())
                .build();
    }

    private String extractSurroundingSnippet(String fullText, String selectedText) {
        if (fullText == null || fullText.isBlank()) return "";
        if (fullText.length() <= 1200) return fullText;
        String probe = selectedText.replaceAll("\\s+", " ").trim();
        if (probe.length() > 60) probe = probe.substring(0, 60);
        int idx = probe.length() >= 6 ? fullText.toLowerCase().indexOf(probe.toLowerCase()) : -1;
        if (idx >= 0) {
            int start = Math.max(0, idx - 550);
            int end = Math.min(fullText.length(), idx + probe.length() + 550);
            return fullText.substring(start, end);
        }
        return fullText.substring(0, 1200);
    }

    private String extractPlainSummary(ExtractedContent ec) {
        if (ec == null || ec.getSummary() == null || ec.getSummary().isBlank()) {
            return "";
        }
        String raw = ec.getSummary().trim();
        if (raw.startsWith("{")) {
            try {
                AiSummaryResponse parsed = objectMapper.readValue(raw, AiSummaryResponse.class);
                if (parsed != null && parsed.getSummary() != null) {
                    return parsed.getSummary().trim();
                }
            } catch (Exception ignored) {
            }
        }
        return raw;
    }

    private ExtractedContent getLatestExtractedOrThrow(Integer documentId) {
        DocumentVersion version = versionRepository
                .findTopByDocument_IdAndIsCurrentTrueOrderByVersionNumberDesc(documentId)
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_VERSION_NOT_EXISTED));
        return extractedContentRepository
                .findTopByDocumentVersion_IdOrderByCreatedAtDesc(version.getId())
                .orElseThrow(() -> new AppException(ErrorCode.DOCUMENT_CONTENT_NOT_EXISTED));
    }
}