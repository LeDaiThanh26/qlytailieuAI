package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentContentResponse {

    private Integer documentId;

    private String documentTitle;

    private Integer versionId;

    private Integer versionNumber;

    private String originalFilename;

    private String content;

    public String getText() {
        return this.content;
    }

    private String extractionMethod;

    public Boolean getUsedOcr() {
        return extractionMethod != null && (
            extractionMethod.toUpperCase().contains("OCR") ||
            extractionMethod.toUpperCase().contains("VISION") ||
            extractionMethod.toUpperCase().contains("GEMINI")
        );
    }

    private String language;

    private LocalDateTime extractedAt;
}