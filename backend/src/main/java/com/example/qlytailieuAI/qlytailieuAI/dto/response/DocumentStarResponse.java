package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentStarResponse {
    private Integer documentId;
    private boolean starred;
}
