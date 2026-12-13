package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiFeedbackRequest {

    // Chấp nhận cả "rating" và "value" (LIKE hoặc DISLIKE)
    @JsonAlias({"value", "rating"})
    @NotBlank(message = "Rating không được để trống")
    private String rating;

    private Boolean isAccurate;

    private String comment;
}