package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SharedDocumentDetailResponse {

    private Integer documentId;

    private String title;

    private String documentType;

    private String status;

    private Integer versionId;

    private Integer versionNumber;

    private String originalFilename;

    private Long fileSize;

    private String accessLevel;

    private LocalDateTime uploadedAt;

    private LocalDateTime sharedAt;

    private LocalDateTime expiresAt;

    private String extractedContent;
}