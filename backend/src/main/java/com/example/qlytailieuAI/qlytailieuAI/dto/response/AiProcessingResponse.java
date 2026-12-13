package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class AiProcessingResponse {

    String extractionMethod;
    String language;
    String extractedText;
    List<AiTextChunkResponse> chunks;

    Boolean isAppropriate;
    Double confidenceScore;
    String autoReviewResult;
    String reviewReason;
    List<Integer> suggestedCategoryIds;
    Boolean categoryClassificationAvailable;
}
