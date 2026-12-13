package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiRagRequest {

    private String question;

    private List<Integer> documentIds;

    private List<AiChunkCandidate> chunks;

    private List<AiChatTurn> history;

    private Integer topK;
}