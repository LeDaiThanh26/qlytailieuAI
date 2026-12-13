package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RejectReviewRequest {

    @NotBlank(message = "REVIEW_REASON_REQUIRED")
    private String reason;
}