package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;
import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentSummaryResponse {
    private Integer documentId;
    private Integer versionId;
    private String summary;
    private List<String> keyPoints;
    private List<String> suggestedQuestions;
    private LocalDateTime generatedAt;
}
