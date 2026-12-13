package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiRagSourceResponse {

    private Integer chunkId;

    private Integer documentId;

    private String documentTitle;

    private Float score;

    private Integer page;

    private String snippet;
}