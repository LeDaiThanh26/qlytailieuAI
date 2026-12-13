package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DocumentVersionResponse {

    Integer id;

    Integer documentId;

    Integer createdByUserId;

    Integer versionNumber;

    String originalFilename;

    Long fileSize;

    String sha256Hash;

    String notes;

    Boolean isCurrent;

    Integer processingTaskId;

    LocalDateTime createdAt;
}