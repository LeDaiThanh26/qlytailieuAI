package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MessageFeedbackRequest {

    @NotBlank(message = "Loại đánh giá không được để trống")
    private String feedbackType;

    private String comment;
}