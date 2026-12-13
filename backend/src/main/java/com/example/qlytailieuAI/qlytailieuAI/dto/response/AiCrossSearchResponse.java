package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCrossSearchResponse {
    private String summary;
    private List<Match> matches;

    @Getter
    @Setter
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Match {
        private Integer chunkId;
        private Integer documentId;
        private String documentTitle;
        private Integer versionId;
        private Integer page;
        private String snippet;
        private Double score;
        private String reason;
    }
}
