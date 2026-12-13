package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCopilotRequest {
    private Integer documentId;
    private String title;
    private String selectedText;
    private String documentContent;
    private String action;
    private String question;
    private String targetLang;
    private List<AiChatTurn> history;
}
