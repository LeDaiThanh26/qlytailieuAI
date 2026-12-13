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
@Table(name = "NhatKyHoatDong")
public class ActivityLog {

    @Id
    @Column(name = "MaNhatKy")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiDung", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_activity_logs_users"))
    User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaPhienBan", referencedColumnName = "MaPhienBan",
            foreignKey = @ForeignKey(name = "FK_activity_logs_document_versions"))
    DocumentVersion documentVersion;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaChiaSe", referencedColumnName = "MaChiaSe",
            foreignKey = @ForeignKey(name = "FK_activity_logs_document_shares"))
    DocumentShare documentShare;

    @Column(name = "NoiDung")
    String action;

    @Column(name = "ChiTiet", columnDefinition = "TEXT")
    String detail;

    @Column(name = "ThoiDiem")
    LocalDateTime occurredAt;

}
