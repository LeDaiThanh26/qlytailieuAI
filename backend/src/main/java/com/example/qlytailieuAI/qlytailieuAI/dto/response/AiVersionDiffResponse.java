package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiVersionDiffResponse {
    private String changelogSummary;
    private List<String> keyChanges;
    private String impactLevel;
    private Integer oldTextLength;
    private Integer newTextLength;
    private DiffStats stats;
    private List<DiffLine> diffLines;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DiffStats {
        private Integer addedLines;
        private Integer removedLines;
        private Integer unchangedLines;
        private Integer similarityPercent;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DiffLine {
        private String op;
        private Integer oldLine;
        private Integer newLine;
        private String text;
    }
}
