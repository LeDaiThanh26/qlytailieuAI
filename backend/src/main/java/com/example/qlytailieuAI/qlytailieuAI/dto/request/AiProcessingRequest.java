package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class AiProcessingRequest {

    Integer taskId;
    Integer documentId;
    Integer documentVersionId;
    String originalFilename;
    String storagePath;
    Long fileSize;
    List<AiCategoryCandidate> availableCategories;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @Builder
    @FieldDefaults(level = AccessLevel.PRIVATE)
    public static class AiCategoryCandidate {
        Integer id;
        String name;
        String description;
    }
}