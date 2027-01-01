package com.example.qlytailieuAI.qlytailieuAI.client;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCheckDuplicateRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCompareRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCopilotRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiCrossSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiKnowledgeGraphRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiMindMapRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiProcessingRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiRagRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiSemanticSearchRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiSummaryRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiVersionDiffRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCheckDuplicateResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCompareResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCopilotResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiCrossSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiKnowledgeGraphResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiMindMapResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiProcessingResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiRagResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSemanticSearchResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiSummaryResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiVersionDiffResponse;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.function.BiConsumer;
import java.util.stream.Stream;

@Slf4j
@Component
@RequiredArgsConstructor
public class AiServiceClient {

    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;
    private final HttpClient streamingHttpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Value("${ai.service.base-url:http://localhost:8000}")
    private String baseUrl;

    @jakarta.annotation.PostConstruct
    void normalizeBaseUrl() {
        if (baseUrl != null) {
            baseUrl = baseUrl.trim().replaceAll("/+$", "");
            if (!baseUrl.startsWith("http://") && !baseUrl.startsWith("https://")) {
                baseUrl = "http://" + baseUrl;
            }
        }
    }

    public AiSemanticSearchResponse semanticSearch(AiSemanticSearchRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/search/semantic",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiSemanticSearchResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiRagResponse askQuestion(AiRagRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/rag/ask",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiRagResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiProcessingResponse processDocument(AiProcessingRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/process",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiProcessingResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public byte[] convertToPdf(String storagePath) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/preview/pdf",
                    new HttpEntity<>(Map.of("storagePath", storagePath), jsonHeaders()),
                    byte[].class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiSummaryResponse summarizeDocument(AiSummaryRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/summarize",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiSummaryResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiCompareResponse compareDocuments(AiCompareRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/compare",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiCompareResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiVersionDiffResponse diffVersions(AiVersionDiffRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/version-diff",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiVersionDiffResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiCopilotResponse runCopilot(AiCopilotRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/copilot",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiCopilotResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiKnowledgeGraphResponse buildKnowledgeGraph(AiKnowledgeGraphRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/knowledge-graph",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiKnowledgeGraphResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiMindMapResponse buildMindMap(AiMindMapRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/mind-map",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiMindMapResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiCrossSearchResponse crossSearch(AiCrossSearchRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/cross-search",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiCrossSearchResponse.class
            );
        } catch (RestClientException exception) {
            log.error("AI processDocument failed: {}", exception.getMessage());
            throw new AppException(
                    ErrorCode.AI_SERVICE_UNAVAILABLE,
                    "Dịch vụ AI không phản hồi hoặc quá thời gian xử lý: " + exception.getMessage()
            );
        }
    }

    public AiCheckDuplicateResponse checkDuplicate(AiCheckDuplicateRequest request) {
        try {
            return restTemplate.postForObject(
                    baseUrl + "/ai/processing/check-duplicate",
                    new HttpEntity<>(request, jsonHeaders()),
                    AiCheckDuplicateResponse.class
            );
        } catch (RestClientException exception) {
            log.warn("AI Service checkDuplicate không khả dụng: {}", exception.getMessage());
            return null;
        }
    }

    public void streamRag(AiRagRequest request, BiConsumer<String, String> onEvent) {
        try {
            String body = objectMapper.writeValueAsString(request);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/ai/rag/ask/stream"))
                    .version(HttpClient.Version.HTTP_1_1)
                    .timeout(Duration.ofMinutes(3))
                    .header("Content-Type", "application/json")
                    .header("Accept", "text/event-stream")
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<Stream<String>> response = streamingHttpClient.send(
                    httpReq,
                    HttpResponse.BodyHandlers.ofLines()
            );
            if (response.statusCode() >= 400) {
                log.error("AI Service streamRag trả về HTTP {}", response.statusCode());
                throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
            }

            try (Stream<String> lines = response.body()) {
                String currentEvent = "message";
                StringBuilder dataBuf = new StringBuilder();
                var iterator = lines.iterator();
                while (iterator.hasNext()) {
                    String line = iterator.next();
                    if (line.isEmpty()) {
                        if (dataBuf.length() > 0) {
                            onEvent.accept(currentEvent, dataBuf.toString());
                            dataBuf.setLength(0);
                        }
                        currentEvent = "message";
                    } else if (line.startsWith("event:")) {
                        currentEvent = line.substring(6).trim();
                    } else if (line.startsWith("data:")) {
                        if (dataBuf.length() > 0) dataBuf.append('\n');
                        dataBuf.append(line.substring(5).trim());
                    }
                }
                if (dataBuf.length() > 0) {
                    onEvent.accept(currentEvent, dataBuf.toString());
                }
            }
        } catch (AppException e) {
            throw e;
        } catch (Exception e) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }
    }

    private HttpHeaders jsonHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    public void deleteDocumentVectors(Integer documentId) {
        if (documentId == null) return;
        try {
            restTemplate.delete(baseUrl + "/ai/vectors/document/" + documentId);
        } catch (RestClientException exception) {
            log.warn("Không thể xóa vector Qdrant cho documentId={}: {}", documentId, exception.getMessage());
        }
    }
}