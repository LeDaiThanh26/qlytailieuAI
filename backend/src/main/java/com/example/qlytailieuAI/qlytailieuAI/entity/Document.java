package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "TaiLieu")
public class Document {

    @Id
    @Column(name = "MaTaiLieu")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiTaiLen", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_documents_users"))
    User uploader;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaThuMuc", referencedColumnName = "MaThuMuc",
            foreignKey = @ForeignKey(name = "FK_documents_folders"))
    Folder folder;

    @Column(name = "TenTaiLieu", length = 255)
    String title;

    @Column(name = "TrangThai")
    String status;

    @Column(name = "LoaiTaiLieu", length = 100)
    String documentType;

    @Column(name = "SieuDuLieu", columnDefinition = "JSON")
    String metadata;

    @Column(name = "DoTinCayPhanLoai", precision = 4, scale = 2)
    BigDecimal classificationConfidence;

    @Column(name = "DaXoa")
    Boolean deleted;

    @Column(name = "NgayXoa")
    LocalDateTime deletedAt;

    @Column(name = "NgayTaiLen")
    LocalDateTime uploadedAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;

}
