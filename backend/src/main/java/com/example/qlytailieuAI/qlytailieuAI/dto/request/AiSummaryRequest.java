package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiSummaryRequest {
    private Integer documentId;
    private String title;
    private String content;
}
