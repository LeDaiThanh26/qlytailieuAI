package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeGraphResponse {
    private String overview;
    private List<DocumentNode> documents;
    private List<AiKnowledgeGraphResponse.Cluster> clusters;
    private List<AiKnowledgeGraphResponse.Concept> concepts;
    private List<AiKnowledgeGraphResponse.Relation> relations;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DocumentNode {
        private Integer id;
        private String title;
        private String format;
        private List<String> categories;
        private String summary;
    }
}
