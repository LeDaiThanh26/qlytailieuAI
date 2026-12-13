package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiCheckDuplicateRequest {
    private String storagePath;
    private String originalFilename;
    private List<AiChunkCandidate> chunks;
}
