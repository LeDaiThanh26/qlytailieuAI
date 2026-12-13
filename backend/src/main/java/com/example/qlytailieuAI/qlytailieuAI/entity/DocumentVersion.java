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
@Table(name = "PhienBanTaiLieu")
public class DocumentVersion {

    @Id
    @Column(name = "MaPhienBan")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaTaiLieu", referencedColumnName = "MaTaiLieu",
            foreignKey = @ForeignKey(name = "FK_document_versions_documents"))
    Document document;

    @Column(name = "MaNguoiTaoPhienBan")
    Integer createdByUserId;

    @Column(name = "SoPhienBan")
    Integer versionNumber;

    @Column(name = "TenFileGoc", length = 255)
    String originalFilename;

    @Column(name = "DuongDanLuuTru", length = 500)
    String storagePath;

    @Column(name = "KichThuoc", columnDefinition = "BIGINT")
    Long fileSize;

    @Column(name = "MaBanSha256", length = 64)
    String sha256Hash;

    @Column(name = "GhiChu", length = 500)
    String notes;

    @Column(name = "LaHienHanh")
    Boolean isCurrent;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

}
