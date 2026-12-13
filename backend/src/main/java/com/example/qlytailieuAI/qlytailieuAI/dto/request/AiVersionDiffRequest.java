package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiVersionDiffRequest {
    private String documentTitle;
    private VersionSide oldVersion;
    private VersionSide newVersion;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class VersionSide {
        private Integer versionId;
        private Integer versionNumber;
        private String fileName;
        private String storagePath;
        private String content;
    }
}
