package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCheckDuplicateResponse {
    private Boolean isSimilar;
    private Double similarity;
    private Integer matchedDocumentId;
    private String matchedDocumentTitle;
    private String matchedSnippet;
}
