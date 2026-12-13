package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCopilotResponse {
    private String answer;
    private String detectedLanguage;
    private String targetLanguage;
    private List<String> suggestedFollowUps;
}
