package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiKnowledgeGraphRequest {

    private List<DocInput> documents;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DocInput {
        private Integer documentId;
        private String title;
        private String format;
        private List<String> categories;
        private String summary;
        private String excerpt;
    }
}
