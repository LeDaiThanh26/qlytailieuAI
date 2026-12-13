package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.AdminDashboardResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AdminFeedbackResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.AiFeedback;
import com.example.qlytailieuAI.qlytailieuAI.entity.Message;
import com.example.qlytailieuAI.qlytailieuAI.entity.ReferenceSource;
import com.example.qlytailieuAI.qlytailieuAI.repository.*;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class AdminDashboardService {

    UserRepository userRepository;
    DocumentRepository documentRepository;
    DocumentVersionRepository documentVersionRepository;
    DocumentCategoryRepository documentCategoryRepository;
    DocumentShareRepository documentShareRepository;
    ConversationRepository conversationRepository;
    MessageRepository messageRepository;
    AiFeedbackRepository aiFeedbackRepository;
    ProcessingTaskRepository processingTaskRepository;
    ReferenceSourceRepository referenceSourceRepository;

    @Transactional(readOnly = true)
    public AdminDashboardResponse getDashboardStats() {
        LocalDateTime now = LocalDateTime.now();
        LocalDate today = LocalDate.now();
        LocalDateTime sevenDaysAgo = today.minusDays(6).atStartOfDay();

        long totalUsers = userRepository.count();
        long activeUsers = userRepository.countByStatusIgnoreCase("ACTIVE");
        long lockedUsers = userRepository.countByStatusIgnoreCase("LOCKED");

        long totalDocuments = documentRepository.countByDeletedFalse();
        long activeDocuments = documentRepository.countByDeletedFalseAndStatusIgnoreCase("ACTIVE");
        long pendingReviewDocuments = documentRepository.countByDeletedFalseAndStatusIgnoreCase("PENDING_REVIEW");
        long rejectedDocuments = documentRepository.countByDeletedFalseAndStatusIgnoreCase("REJECTED");
        long processingDocuments = documentRepository.countByDeletedFalseAndStatusIgnoreCase("UPLOADED")
                + documentRepository.countByDeletedFalseAndStatusIgnoreCase("PROCESSING");
        long failedDocuments = documentRepository.countByDeletedFalseAndStatusIgnoreCase("FAILED");
        long trashedDocuments = documentRepository.countByDeletedTrue();

        long totalStorageBytes = documentVersionRepository.sumActiveFileSize();

        long totalConversations = conversationRepository.count();
        long totalUserQuestions = messageRepository.countBySenderRoleIgnoreCase("USER");
        long totalAiAnswers = messageRepository.countBySenderRoleIgnoreCase("AI")
                + messageRepository.countBySenderRoleIgnoreCase("ASSISTANT");

        long activeShares = documentShareRepository.countActiveShares(now);

        long totalFeedbacks = aiFeedbackRepository.count();
        long likeCount = aiFeedbackRepository.countByRatingIgnoreCase("LIKE");
        long dislikeCount = aiFeedbackRepository.countByRatingIgnoreCase("DISLIKE");

        List<AdminDashboardResponse.MetricCount> byFormat = documentRepository.countActiveByFormat()
                .stream()
                .map(row -> AdminDashboardResponse.MetricCount.builder()
                        .label(row[0] != null ? String.valueOf(row[0]) : "OTHER")
                        .count(((Number) row[1]).longValue())
                        .build())
                .limit(8)
                .toList();

        List<AdminDashboardResponse.MetricCount> byCategory = documentCategoryRepository.countDocumentsPerCategory()
                .stream()
                .map(row -> AdminDashboardResponse.MetricCount.builder()
                        .label(row[0] != null ? String.valueOf(row[0]) : "Khác")
                        .count(((Number) row[1]).longValue())
                        .build())
                .limit(8)
                .toList();

        List<AdminDashboardResponse.MetricCount> byProcessing = processingTaskRepository.countGroupedByStatus()
                .stream()
                .map(row -> AdminDashboardResponse.MetricCount.builder()
                        .label(row[0] != null ? String.valueOf(row[0]) : "UNKNOWN")
                        .count(((Number) row[1]).longValue())
                        .build())
                .toList();

        Map<String, Long> uploadsMap = new HashMap<>();
        for (Object[] row : documentRepository.countUploadsPerDay(sevenDaysAgo)) {
            if (row[0] != null && row[1] != null) {
                uploadsMap.put(String.valueOf(row[0]), ((Number) row[1]).longValue());
            }
        }

        Map<String, Long> questionsMap = new HashMap<>();
        for (Object[] row : messageRepository.countQuestionsPerDay(sevenDaysAgo)) {
            if (row[0] != null && row[1] != null) {
                questionsMap.put(String.valueOf(row[0]), ((Number) row[1]).longValue());
            }
        }

        List<AdminDashboardResponse.DailyMetric> dailyTrend = new ArrayList<>();
        for (int i = 6; i >= 0; i--) {
            String day = today.minusDays(i).toString();
            dailyTrend.add(AdminDashboardResponse.DailyMetric.builder()
                    .date(day)
                    .uploads(uploadsMap.getOrDefault(day, 0L))
                    .questions(questionsMap.getOrDefault(day, 0L))
                    .build());
        }

        return AdminDashboardResponse.builder()
                .totalUsers(totalUsers)
                .activeUsers(activeUsers)
                .lockedUsers(lockedUsers)
                .totalDocuments(totalDocuments)
                .activeDocuments(activeDocuments)
                .pendingReviewDocuments(pendingReviewDocuments)
                .rejectedDocuments(rejectedDocuments)
                .processingDocuments(processingDocuments)
                .failedDocuments(failedDocuments)
                .trashedDocuments(trashedDocuments)
                .totalStorageBytes(totalStorageBytes)
                .totalConversations(totalConversations)
                .totalUserQuestions(totalUserQuestions)
                .totalAiAnswers(totalAiAnswers)
                .activeShares(activeShares)
                .totalFeedbacks(totalFeedbacks)
                .likeCount(likeCount)
                .dislikeCount(dislikeCount)
                .documentsByFormat(byFormat)
                .documentsByCategory(byCategory)
                .processingByStatus(byProcessing)
                .dailyTrend(dailyTrend)
                .build();
    }

    @Transactional(readOnly = true)
    public List<AdminFeedbackResponse> getFeedbacks(String rating) {
        String normalizedRating = (rating == null || rating.isBlank()) ? null : rating.trim().toUpperCase();
        List<AiFeedback> feedbacks = aiFeedbackRepository.findAllWithDetails(normalizedRating);
        if (feedbacks.isEmpty()) {
            return List.of();
        }

        List<Integer> messageIds = feedbacks.stream()
                .map(f -> f.getMessage().getId())
                .distinct()
                .toList();

        List<String> convIds = feedbacks.stream()
                .map(f -> f.getMessage().getConversation().getId())
                .distinct()
                .toList();

        Map<Integer, List<String>> docTitlesByMsgId = new HashMap<>();
        for (ReferenceSource ref : referenceSourceRepository.findByMessage_IdInWithDetails(messageIds)) {
            Integer msgId = ref.getMessage().getId();
            String docTitle = ref.getTextChunk().getExtractedContent().getDocumentVersion().getDocument().getTitle();
            if (docTitle != null && !docTitle.isBlank()) {
                docTitlesByMsgId.computeIfAbsent(msgId, k -> new ArrayList<>());
                List<String> titles = docTitlesByMsgId.get(msgId);
                if (!titles.contains(docTitle)) {
                    titles.add(docTitle);
                }
            }
        }

        Map<String, List<Message>> messagesByConvId = new HashMap<>();
        for (Message m : messageRepository.findAllByConversation_IdInOrderBySentAtAsc(convIds)) {
            messagesByConvId.computeIfAbsent(m.getConversation().getId(), k -> new ArrayList<>()).add(m);
        }

        List<AdminFeedbackResponse> result = new ArrayList<>();
        for (AiFeedback f : feedbacks) {
            Message aiMsg = f.getMessage();
            String convId = aiMsg.getConversation().getId();
            String questionContent = null;
            List<Message> convMsgs = messagesByConvId.getOrDefault(convId, List.of());
            for (int i = 0; i < convMsgs.size(); i++) {
                if (Objects.equals(convMsgs.get(i).getId(), aiMsg.getId())) {
                    for (int j = i - 1; j >= 0; j--) {
                        if ("USER".equalsIgnoreCase(convMsgs.get(j).getSenderRole())) {
                            questionContent = convMsgs.get(j).getContent();
                            break;
                        }
                    }
                    break;
                }
            }

            result.add(AdminFeedbackResponse.builder()
                    .id(f.getId())
                    .rating(f.getRating())
                    .isAccurate(f.getIsAccurate())
                    .comment(f.getComment())
                    .createdAt(f.getCreatedAt())
                    .userId(f.getUser() != null ? f.getUser().getId() : null)
                    .userName(f.getUser() != null ? f.getUser().getFullName() : null)
                    .userEmail(f.getUser() != null ? f.getUser().getEmail() : null)
                    .messageId(aiMsg.getId())
                    .conversationId(convId)
                    .questionContent(questionContent)
                    .answerContent(aiMsg.getContent())
                    .documentTitles(docTitlesByMsgId.getOrDefault(aiMsg.getId(), List.of()))
                    .build());
        }
        return result;
    }
}
