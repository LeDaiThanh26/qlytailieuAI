package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiSemanticSearchRequest {

    private String query;

    private List<Integer> documentIds;

    private Integer topK;

    private List<AiChunkCandidate> chunks;
}