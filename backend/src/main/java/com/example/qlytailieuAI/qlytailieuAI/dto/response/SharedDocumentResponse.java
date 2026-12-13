package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SharedDocumentResponse {

    private Integer shareId;

    private Integer documentId;

    private String documentTitle;

    private String documentType;

    private String accessLevel;

    private Integer sharedByUserId;

    private String sharedByUserName;

    private String sharedByUserEmail;

    private Integer ownerId;

    private String ownerName;

    private String originalFilename;

    private Long fileSize;

    private String status;

    private Integer versionId;

    private Integer versionNumber;

    private LocalDateTime uploadedAt;

    private LocalDateTime updatedAt;

    private LocalDateTime sharedAt;

    private LocalDateTime expiresAt;

    private Boolean starred;
}