package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentCrossSearchResponse {
    private Integer sourceDocumentId;
    private String summary;
    private List<AiCrossSearchResponse.Match> matches;
}
