package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCrossSearchRequest {
    private Integer sourceDocumentId;
    private String sourceTitle;
    private String selectedText;
    private String surroundingContext;
    private List<AiChunkCandidate> chunks;
    private Integer topK;
}
