package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DocumentResponse {

    Integer id;

    Integer uploaderId;

    String uploaderName;

    String uploaderEmail;

    Integer folderId;

    String folderName;

    String title;

    String status;

    String processingStatus;

    String reviewStatus;

    String documentType;

    String metadata;

    BigDecimal classificationConfidence;

    String originalFilename;

    Long fileSize;

    Integer currentVersion;

    Integer processingTaskId;

    String notes;

    String description;

    List<CategoryResponse> categories;

    Boolean starred;

    LocalDateTime uploadedAt;

    LocalDateTime updatedAt;

    LocalDateTime deletedAt;
}