package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "CuocHoiThoai")
public class Conversation {

    @Id
    @Column(name = "MaCuocHoiThoai")
    String id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiDung", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_conversations_users"))
    User user;

    @Column(name = "TenCuocHoiThoai", length = 200)
    String title;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;

    @Column(name = "PhamViTaiLieu", length = 500)
    String documentIds;

}
