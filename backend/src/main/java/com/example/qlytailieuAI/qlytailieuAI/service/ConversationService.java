package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.CreateConversationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.UpdateConversationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.ConversationResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.MessageResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.SourceResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Conversation;
import com.example.qlytailieuAI.qlytailieuAI.entity.Message;
import com.example.qlytailieuAI.qlytailieuAI.entity.ReferenceSource;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.repository.AiFeedbackRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ConversationRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.MessageRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.ReferenceSourceRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class ConversationService {

    private final ConversationRepository conversationRepository;
    private final MessageRepository messageRepository;
    private final ReferenceSourceRepository referenceSourceRepository;
    private final AiFeedbackRepository aiFeedbackRepository;

    // Tạo cuộc hội thoại mới.
    public ConversationResponse create(
            CreateConversationRequest request,
            User user
    ) {

        LocalDateTime now = LocalDateTime.now();

        String scopeStr = (request.getDocumentIds() != null && !request.getDocumentIds().isEmpty())
                ? String.join(",", request.getDocumentIds())
                : null;

        Conversation conversation = Conversation.builder()
                .id(UUID.randomUUID().toString())
                .user(user)
                .title(
                        request.getTitle() == null
                                || request.getTitle().isBlank()
                                ? "Cuộc hội thoại mới"
                                : request.getTitle().trim()
                )
                .documentIds(scopeStr)
                .createdAt(now)
                .updatedAt(now)
                .build();

        conversation = conversationRepository.save(conversation);

        return toConversationResponse(conversation);
    }

    // Lấy danh sách hội thoại của người dùng.
    @Transactional(readOnly = true)
    public List<ConversationResponse> getMyConversations(User user) {

        return conversationRepository
                .findAllByUser_IdOrderByUpdatedAtDesc(user.getId())
                .stream()
                .map(this::toConversationResponse)
                .toList();
    }

    // Xem thông tin một hội thoại.
    @Transactional(readOnly = true)
    public ConversationResponse getDetail(
            String conversationId,
            User user
    ) {

        Conversation conversation = getOwnedConversation(
                conversationId,
                user
        );

        return toConversationResponse(conversation);
    }

    // Đổi tên cuộc hội thoại.
    @Transactional
    public ConversationResponse rename(
            String conversationId,
            UpdateConversationRequest request,
            User user
    ) {
        Conversation conversation = getOwnedConversation(conversationId, user);
        conversation.setTitle(request.getTitle().trim());
        conversation.setUpdatedAt(LocalDateTime.now());
        conversation = conversationRepository.save(conversation);
        return toConversationResponse(conversation);
    }

    // Xóa hội thoại và các tin nhắn thuộc hội thoại đó.
    @Transactional
    public void delete(String conversationId, User user) {

        Conversation conversation = getOwnedConversation(
                conversationId,
                user
        );

        List<Message> messages = messageRepository
                .findAllByConversation_IdOrderBySentAtAsc(conversationId);

        List<Integer> messageIds = messages.stream().map(Message::getId).toList();
        if (!messageIds.isEmpty()) {
            referenceSourceRepository.deleteAllByMessage_IdIn(messageIds);
            aiFeedbackRepository.deleteAllByMessage_IdIn(messageIds);
        }

        messageRepository.deleteAllByConversation_Id(conversationId);

        conversationRepository.delete(conversation);
    }

    // Lấy lịch sử tin nhắn kèm theo các nguồn tham khảo (Sources)
    @Transactional(readOnly = true)
    public List<MessageResponse> getMessages(
            String conversationId,
            User user
    ) {

        getOwnedConversation(conversationId, user);

        List<Message> messages = messageRepository
                .findAllByConversation_IdOrderBySentAtAsc(conversationId);

        List<Integer> messageIds = messages.stream().map(Message::getId).toList();
        Map<Integer, List<SourceResponse>> sourceMap = new HashMap<>();

        if (!messageIds.isEmpty()) {
            try {
                List<ReferenceSource> refs = referenceSourceRepository.findByMessage_IdInWithDetails(messageIds);
                for (ReferenceSource ref : refs) {
                    if (ref.getMessage() == null) continue;
                    Integer msgId = ref.getMessage().getId();
                    var chunk = ref.getTextChunk();
                    if (chunk == null || chunk.getExtractedContent() == null) continue;
                    var ver = chunk.getExtractedContent().getDocumentVersion();
                    if (ver == null || ver.getDocument() == null) continue;
                    var doc = ver.getDocument();

                    SourceResponse sr = ChunkLocationHelper.toSourceResponse(
                            chunk,
                            ref.getRelevanceScore(),
                            chunk.getContent()
                    );

                    sourceMap.computeIfAbsent(msgId, k -> new ArrayList<>()).add(sr);
                }
                sourceMap.values().forEach(list -> list.sort((a, b) -> {
                    float sa = a.getScore() != null ? a.getScore() : 0f;
                    float sb = b.getScore() != null ? b.getScore() : 0f;
                    return Float.compare(sb, sa);
                }));
            } catch (Exception e) {
                // An toàn fallback nếu chưa có dữ liệu nguồn
            }
        }

        return messages.stream()
                .map(m -> MessageResponse.builder()
                        .id(m.getId())
                        .senderRole(m.getSenderRole())
                        .content(m.getContent())
                        .sentAt(m.getSentAt())
                        .sources(sourceMap.getOrDefault(m.getId(), List.of()))
                        .build())
                .toList();
    }

    // Kiểm tra quyền sở hữu hội thoại.
    public Conversation getOwnedConversation(
            String conversationId,
            User user
    ) {

        return conversationRepository
                .findByIdAndUser_Id(conversationId, user.getId())
                .orElseThrow(() ->
                        new AppException(ErrorCode.FORBIDDEN)
                );
    }

    private ConversationResponse toConversationResponse(
            Conversation conversation
    ) {

        List<String> docIds = (conversation.getDocumentIds() != null && !conversation.getDocumentIds().isBlank())
                ? Arrays.stream(conversation.getDocumentIds().split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .toList()
                : List.of();

        return ConversationResponse.builder()
                .id(conversation.getId())
                .title(conversation.getTitle())
                .documentIds(docIds)
                .createdAt(conversation.getCreatedAt())
                .updatedAt(conversation.getUpdatedAt())
                .build();
    }

    private MessageResponse toMessageResponse(Message message) {

        return MessageResponse.builder()
                .id(message.getId())
                .senderRole(message.getSenderRole())
                .content(message.getContent())
                .sentAt(message.getSentAt())
                .build();
    }
}