package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiMindMapResponse {
    private MindMapNode root;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class MindMapNode {
        private String id;
        private String label;
        private String summary;
        private Integer pageHint;
        private List<MindMapNode> children;
    }
}
