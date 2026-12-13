package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCompareRequest {
    private DocInput docA;
    private DocInput docB;
    private String focus;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DocInput {
        private Integer documentId;
        private String title;
        private String content;
    }
}
