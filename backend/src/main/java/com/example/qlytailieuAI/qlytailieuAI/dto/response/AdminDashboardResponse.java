package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class AdminDashboardResponse {

    long totalUsers;
    long activeUsers;
    long lockedUsers;

    long totalDocuments;
    long activeDocuments;
    long pendingReviewDocuments;
    long rejectedDocuments;
    long processingDocuments;
    long failedDocuments;
    long trashedDocuments;

    long totalStorageBytes;

    long totalConversations;
    long totalUserQuestions;
    long totalAiAnswers;

    long activeShares;

    long totalFeedbacks;
    long likeCount;
    long dislikeCount;

    List<MetricCount> documentsByFormat;
    List<MetricCount> documentsByCategory;
    List<MetricCount> processingByStatus;
    List<DailyMetric> dailyTrend;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    @FieldDefaults(level = AccessLevel.PRIVATE)
    public static class MetricCount {
        String label;
        long count;
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    @FieldDefaults(level = AccessLevel.PRIVATE)
    public static class DailyMetric {
        String date;
        long uploads;
        long questions;
    }
}
