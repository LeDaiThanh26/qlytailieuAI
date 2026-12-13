package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentVersionDiffResponse {
    private Integer documentId;
    private String documentTitle;
    private VersionMeta baseVersion;
    private VersionMeta targetVersion;
    private String changelogSummary;
    private List<String> keyChanges;
    private String impactLevel;
    private AiVersionDiffResponse.DiffStats stats;
    private List<AiVersionDiffResponse.DiffLine> diffLines;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class VersionMeta {
        private Integer versionId;
        private Integer versionNumber;
        private String fileName;
        private String notes;
        private Long fileSize;
        private LocalDateTime createdAt;
    }
}
