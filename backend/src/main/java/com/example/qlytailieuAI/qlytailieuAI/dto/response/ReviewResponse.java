package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReviewResponse {

    private Integer reviewId;

    private Integer documentId;
    private String documentTitle;

    private Integer versionId;
    private Integer versionNumber;

    private String originalFilename;
    private Long fileSize;

    private String autoReviewResult;

    private String reviewResult;
    private String reason;

    private Integer reviewerId;
    private String reviewerName;
    private String submittedBy;
    private LocalDateTime createdAt;
    private LocalDateTime reviewedAt;
}