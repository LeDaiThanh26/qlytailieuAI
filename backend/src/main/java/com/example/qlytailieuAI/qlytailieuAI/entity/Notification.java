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
@Table(name = "ThongBao")
public class Notification {

    @Id
    @Column(name = "MaThongBao")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @Column(name = "MaNguoiTao")
    Integer createdByUserId;

    @Column(name = "TieuDe", length = 200)
    String title;

    @Column(name = "NoiDung", columnDefinition = "TEXT")
    String content;

    @Column(name = "NgayBatDau")
    LocalDateTime startDate;

    @Column(name = "NgayKetThuc")
    LocalDateTime endDate;

    @Column(name = "TrangThai")
    String status;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;

}
