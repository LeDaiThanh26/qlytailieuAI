package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiChatTurn;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiChunkCandidate;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiRagRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AskQuestionRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiRagResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiRagSourceResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AskQuestionResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.SourceResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.*;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;

@Slf4j
@Service
@RequiredArgsConstructor
public class RagService {

    private final ConversationService conversationService;
    private final ConversationRepository conversationRepository;
    private final DocumentRepository documentRepository;
    private final MessageRepository messageRepository;
    private final TextChunkRepository textChunkRepository;
    private final ReferenceSourceRepository referenceSourceRepository;
    private final AiServiceClient aiServiceClient;
    private final ObjectMapper objectMapper;
    private final PlatformTransactionManager transactionManager;

    private record PreparedRagContext(
            String conversationId,
            String question,
            Set<Integer> allowedDocumentIds,
            List<Integer> selectedDocumentIds,
            AiRagRequest aiRequest
    ) {}

    private PreparedRagContext prepareRagContext(
            String conversationId,
            AskQuestionRequest request,
            User user
    ) {
        Conversation conversation = conversationService.getOwnedConversation(conversationId, user);
        List<Integer> accessibleDocumentIds = documentRepository.findAccessibleIds(user.getId());
        Set<Integer> allowedDocumentIds = new HashSet<>(accessibleDocumentIds);

        List<Integer> selectedDocumentIds;
        if (request.getDocumentIds() != null && !request.getDocumentIds().isEmpty()) {
            if (!allowedDocumentIds.containsAll(request.getDocumentIds())) {
                throw new AppException(ErrorCode.FORBIDDEN);
            }
            selectedDocumentIds = request.getDocumentIds().stream().distinct().toList();
            if (conversation.getDocumentIds() == null || conversation.getDocumentIds().isBlank()) {
                conversation.setDocumentIds(
                        String.join(",", selectedDocumentIds.stream().map(String::valueOf).toList())
                );
            }
        } else if (conversation.getDocumentIds() != null && !conversation.getDocumentIds().isBlank()) {
            List<Integer> convDocIds = Arrays.stream(conversation.getDocumentIds().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .map(Integer::parseInt)
                    .filter(allowedDocumentIds::contains)
                    .toList();
            selectedDocumentIds = !convDocIds.isEmpty() ? convDocIds : new ArrayList<>(allowedDocumentIds);
        } else {
            selectedDocumentIds = new ArrayList<>(allowedDocumentIds);
        }

        if (selectedDocumentIds.isEmpty()) {
            throw new AppException(ErrorCode.DOCUMENT_NOT_EXISTED);
        }

        List<Message> previousMessages = messageRepository
                .findAllByConversation_IdOrderBySentAtAsc(conversationId);
        int historyStart = Math.max(0, previousMessages.size() - 8);
        List<AiChatTurn> historyTurns = previousMessages.subList(historyStart, previousMessages.size())
                .stream()
                .filter(m -> m.getContent() != null && !m.getContent().isBlank())
                .map(m -> AiChatTurn.builder()
                        .role("USER".equalsIgnoreCase(m.getSenderRole()) ? "USER" : "ASSISTANT")
                        .content(m.getContent().trim())
                        .build())
                .toList();

        Message questionMessage = Message.builder()
                .conversation(conversation)
                .senderRole("USER")
                .content(request.getQuestion().trim())
                .sentAt(LocalDateTime.now())
                .build();
        messageRepository.save(questionMessage);

        List<TextChunkRepository.ActiveChunkProjection> activeChunks =
                textChunkRepository.findActiveChunkProjectionsByDocumentIds(selectedDocumentIds);
        List<AiChunkCandidate> chunkCandidates = new ArrayList<>(activeChunks.size());
        for (var tc : activeChunks) {
            Integer page = ChunkLocationHelper.resolvePageFast(tc.getMetadata(), tc.getContent());
            chunkCandidates.add(AiChunkCandidate.builder()
                    .chunkId(tc.getChunkId())
                    .documentId(tc.getDocumentId())
                    .documentTitle(tc.getDocumentTitle())
                    .versionId(tc.getVersionId())
                    .sequenceNumber(tc.getSequenceNumber())
                    .content(tc.getContent())
                    .page(page != null ? page : 1)
                    .build());
        }

        AiRagRequest aiRequest = AiRagRequest.builder()
                .question(request.getQuestion().trim())
                .documentIds(selectedDocumentIds)
                .chunks(chunkCandidates)
                .history(historyTurns)
                .topK(request.getTopK() == null ? 5 : request.getTopK())
                .build();

        return new PreparedRagContext(
                conversationId,
                request.getQuestion().trim(),
                allowedDocumentIds,
                selectedDocumentIds,
                aiRequest
        );
    }

    private AskQuestionResponse persistRagAnswer(
            PreparedRagContext ctx,
            AiRagResponse aiResponse
    ) {
        Conversation conversation = conversationRepository.findById(ctx.conversationId())
                .orElseThrow(() -> new AppException(ErrorCode.INVALID_REQUEST));

        Message answerMessage = Message.builder()
                .conversation(conversation)
                .senderRole("AI")
                .content(aiResponse.getAnswer())
                .sentAt(LocalDateTime.now())
                .build();
        messageRepository.save(answerMessage);

        List<AiRagSourceResponse> aiSources =
                aiResponse.getSources() == null ? List.of() : aiResponse.getSources();

        List<Integer> chunkIds = aiSources.stream()
                .map(AiRagSourceResponse::getChunkId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        Map<Integer, TextChunk> chunkById = new HashMap<>();
        if (!chunkIds.isEmpty()) {
            for (TextChunk tc : textChunkRepository.findAllById(chunkIds)) {
                chunkById.put(tc.getId(), tc);
            }
        }

        List<ReferenceSource> references = new ArrayList<>();
        List<SourceResponse> sourceResponses = new ArrayList<>();
        Set<Integer> processedChunkIds = new HashSet<>();

        for (AiRagSourceResponse aiSource : aiSources) {
            if (aiSource.getChunkId() == null || !processedChunkIds.add(aiSource.getChunkId())) {
                continue;
            }
            TextChunk chunk = chunkById.get(aiSource.getChunkId());
            if (chunk == null) {
                continue;
            }
            Document document = chunk.getExtractedContent().getDocumentVersion().getDocument();
            if (!ctx.allowedDocumentIds().contains(document.getId())
                    || !ctx.selectedDocumentIds().contains(document.getId())) {
                continue;
            }

            float relevance = aiSource.getScore() != null ? aiSource.getScore() : 1.0f;
            references.add(ReferenceSource.builder()
                    .message(answerMessage)
                    .textChunk(chunk)
                    .relevanceScore(relevance)
                    .build());

            String rawSnippet = (chunk.getContent() != null && !chunk.getContent().isBlank())
                    ? chunk.getContent()
                    : aiSource.getSnippet();
            sourceResponses.add(ChunkLocationHelper.toSourceResponse(chunk, relevance, rawSnippet));
        }

        if (!references.isEmpty()) {
            referenceSourceRepository.saveAll(references);
        }

        conversation.setUpdatedAt(LocalDateTime.now());
        if (conversation.getTitle() == null
                || conversation.getTitle().isBlank()
                || conversation.getTitle().toLowerCase().contains("mới")) {
            String title = ctx.question();
            conversation.setTitle(title.length() > 200 ? title.substring(0, 197) + "..." : title);
        }
        conversationRepository.save(conversation);

        return AskQuestionResponse.builder()
                .messageId(answerMessage.getId())
                .answer(aiResponse.getAnswer())
                .sources(sourceResponses)
                .build();
    }

    @Transactional
    public AskQuestionResponse askQuestion(
            String conversationId,
            AskQuestionRequest request,
            User user
    ) {
        PreparedRagContext ctx = prepareRagContext(conversationId, request, user);
        AiRagResponse aiResponse = aiServiceClient.askQuestion(ctx.aiRequest());
        if (aiResponse == null || aiResponse.getAnswer() == null || aiResponse.getAnswer().isBlank()) {
            throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
        }
        return persistRagAnswer(ctx, aiResponse);
    }

    public SseEmitter askQuestionStream(
            String conversationId,
            AskQuestionRequest request,
            User user
    ) {
        PreparedRagContext ctx = new TransactionTemplate(transactionManager)
                .execute(status -> prepareRagContext(conversationId, request, user));

        SseEmitter emitter = new SseEmitter(180_000L);
        CompletableFuture.runAsync(() -> {
            try {
                final boolean[] completedSent = {false};
                aiServiceClient.streamRag(ctx.aiRequest(), (event, data) -> {
                    try {
                        if ("done".equals(event)) {
                            AiRagResponse aiRes = objectMapper.readValue(data, AiRagResponse.class);
                            if (aiRes == null || aiRes.getAnswer() == null || aiRes.getAnswer().isBlank()) {
                                throw new AppException(ErrorCode.AI_SERVICE_UNAVAILABLE);
                            }
                            AskQuestionResponse saved = new TransactionTemplate(transactionManager)
                                    .execute(status -> persistRagAnswer(ctx, aiRes));
                            emitter.send(SseEmitter.event()
                                    .name("done")
                                    .data(objectMapper.writeValueAsString(saved)));
                            completedSent[0] = true;
                        } else {
                            emitter.send(SseEmitter.event().name(event).data(data));
                        }
                    } catch (Exception sendEx) {
                        throw new RuntimeException(sendEx);
                    }
                });
                if (!completedSent[0]) {
                    emitter.send(SseEmitter.event()
                            .name("error")
                            .data(objectMapper.writeValueAsString(Map.of("message", "Không nhận được phản hồi hoàn chỉnh từ AI."))));
                }
                emitter.complete();
            } catch (Exception ex) {
                log.error("Lỗi khi stream RAG cho conversationId={}: {}", conversationId, ex.getMessage(), ex);
                try {
                    emitter.send(SseEmitter.event()
                            .name("error")
                            .data(objectMapper.writeValueAsString(Map.of("message", "Dịch vụ AI tạm thời gián đoạn. Vui lòng thử lại."))));
                } catch (Exception ignored) {
                }
                emitter.complete();
            }
        });
        return emitter;
    }
}