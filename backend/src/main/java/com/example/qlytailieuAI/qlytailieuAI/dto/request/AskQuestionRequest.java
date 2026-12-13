package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AskQuestionRequest {

    @NotBlank(message = "Câu hỏi không được để trống")
    private String question;

    // Không truyền hoặc danh sách rỗng:
    // AI tìm kiếm trên toàn bộ tài liệu người dùng được phép truy cập.
    private List<Integer> documentIds;

    @Min(1)
    @Max(50)
    @Builder.Default
    private Integer topK = 5;
}