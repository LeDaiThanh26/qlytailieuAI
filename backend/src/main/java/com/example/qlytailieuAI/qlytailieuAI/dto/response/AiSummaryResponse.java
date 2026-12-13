package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiSummaryResponse {
    private String summary;
    private List<String> keyPoints;
    private List<String> suggestedQuestions;
}
