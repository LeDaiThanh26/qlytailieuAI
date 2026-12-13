package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DuplicateCheckResponse {
    private boolean hasDuplicate;
    private String matchType; // NONE | EXACT_FILE | SIMILAR_CONTENT
    private double similarity;
    private Integer matchedDocumentId;
    private String matchedDocumentTitle;
    private String matchedOriginalFilename;
    private Integer matchedCurrentVersion;
    private Integer matchedFolderId;
    private String matchedSnippet;
    private LocalDateTime matchedUpdatedAt;
}
