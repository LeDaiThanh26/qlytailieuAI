package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SourceResponse {

    private Integer documentId;

    private String documentTitle;

    private Integer versionId;

    private Integer chunkId;

    private Integer chunkIndex;

    private Integer page;

    private String sheet;

    private String documentFormat;

    private String snippet;

    private Float score;
}