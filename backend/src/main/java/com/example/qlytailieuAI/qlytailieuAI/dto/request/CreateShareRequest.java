package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateShareRequest {

    // ID người dùng được chia sẻ.
    // Để null nếu muốn tạo liên kết chia sẻ công khai.
    private Integer sharedToUserId;

    // Email người dùng được chia sẻ (nếu không truyền sharedToUserId)
    private String email;

    // VIEW hoặc DOWNLOAD.
    @NotBlank(message = "Access level không được để trống")
    private String accessLevel;

    // Thời hạn liên kết. Null nghĩa là không hết hạn.
    @Future(message = "Thời hạn chia sẻ phải ở tương lai")
    private LocalDateTime expiresAt;
}