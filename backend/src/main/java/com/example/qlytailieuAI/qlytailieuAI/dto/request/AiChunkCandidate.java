package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiChunkCandidate {

    private Integer chunkId;

    private Integer documentId;

    private String documentTitle;

    private Integer versionId;

    private Integer sequenceNumber;

    private String content;

    private Integer page;
}
