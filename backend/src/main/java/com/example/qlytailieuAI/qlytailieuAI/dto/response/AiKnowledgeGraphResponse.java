package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiKnowledgeGraphResponse {
    private String overview;
    private List<Cluster> clusters;
    private List<Concept> concepts;
    private List<Relation> relations;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Cluster {
        private String id;
        private String label;
        private String color;
        private List<Integer> documentIds;
    }

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Concept {
        private String id;
        private String label;
        private String type;
        private String description;
        private Integer importance;
        private List<Integer> documentIds;
    }

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Relation {
        private Integer sourceDocId;
        private Integer targetDocId;
        private String label;
        private Integer strength;
    }
}
