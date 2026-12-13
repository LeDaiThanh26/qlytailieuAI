package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentMindMapResponse {
    private Integer documentId;
    private String documentTitle;
    private AiMindMapResponse.MindMapNode root;
}
