package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import com.example.qlytailieuAI.qlytailieuAI.entity.ExtractedContent;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class ExtractedContentResponse {

    Integer id;
    Integer documentVersionId;
    String content;
    String extractionMethod;
    String language;
    LocalDateTime createdAt;

    public static ExtractedContentResponse fromEntity(ExtractedContent content) {
        return ExtractedContentResponse.builder()
                .id(content.getId())
                .documentVersionId(content.getDocumentVersion().getId())
                .content(content.getContent())
                .extractionMethod(content.getExtractionMethod())
                .language(content.getLanguage())
                .createdAt(content.getCreatedAt())
                .build();
    }
}